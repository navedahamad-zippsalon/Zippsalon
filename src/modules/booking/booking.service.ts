import { BillingInvoiceStatus, BillingPaymentMode, BookingStatus, BookingMedium, BookingSource, PaymentMethod, PaymentStatus, Prisma, StaffAvailabilityStatus } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { acquireLock, releaseLock } from '../../infrastructure/redis/cache';
import { createClient as createRazorpayClient } from '../payment-gateway/razorpay.service';
import crypto from 'crypto';
import { normalizeEnumToken, normalizeFilterValue, normalizePagination } from '../../common/utils/filter-utils';
import { cancelBookingFinance, recordEligibleBookingFinance } from './booking-finance.service';
import { hasSalonPermission } from '../../common/utils/permission.util';
import { isVendorUser } from '../../common/utils/role.util';
import { isBranchModuleEnabled, isBranchModuleEnabledForSalon, resolveBranchSelection } from '../salon/branch-access.service';
import { resolveSalonCustomer } from '../customer/customer.service';
import { syncBookingInventoryConsumption } from '../inventory/service-consumption.service';
import { customerDiscoveryConfig, isWithinMaximumAdvanceBookingWindow } from '../../config/customer-discovery';
import {
  findAvailablePublicStaff,
  isStaffAvailabilityBlockingStatus,
  isPendingReservationExpired,
} from '../direct-booking/public-booking-scheduling';
import { createRazorpayRefund } from './payment-refund.service';
import { getBookingAppointmentTimeFields } from './booking-time';
import { calculateItemizedInvoiceTotals, resolveConfiguredCategoryGstRates } from '../billing/billing-calculation';
import { bookingCustomerView } from './booking-customer';
import { publishBookingSlotChange } from '../../infrastructure/realtime/booking-slot-events';
import { publishSlotAvailabilityUpdated } from '../../infrastructure/realtime/slot-socket';
import {
  getApplicableWorkingHoursForDay,
  getLocalDateBounds,
  getLocalDateTimeParts,
  getWorkingHoursViolation,
} from '../salon/branch-working-hours';
import { paymentService } from '../payments/payment.service';
import { processReferralRewardsForCustomer } from '../customer/referral.service';
import {
  calculateRedeemableAmount,
  getIndiaRedemptionPeriods,
  getWalletRedemptionSettings,
} from '../customer/wallet-redemption-policy';

type BookingActor = { userId: string; roles: string[] };
type BookingPriceItem = { price: number | string; quantity?: number };

const dobFromAge = (age?: number) => age === undefined
  ? undefined
  : new Date(`${new Date().getUTCFullYear() - age}-01-01T00:00:00.000Z`);

export function validateFutureBookingDate(value: string | Date, now = Date.now()) {
  if (typeof value === "string" && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    throw { status: 400, code: "INVALID_BOOKING_DATE", message: "Booking date and time must include a timezone." };
  }
  const bookingDate = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(bookingDate.getTime())) {
    throw { status: 400, code: "INVALID_BOOKING_DATE", message: "Invalid booking date and time." };
  }
  if (bookingDate.getTime() < now) {
    throw { status: 400, code: "BOOKING_DATE_IN_PAST", message: "Booking date and time cannot be in the past." };
  }
  if (!isWithinMaximumAdvanceBookingWindow(bookingDate, now)) {
    throw {
      status: 400,
      code: "BOOKING_TOO_FAR_IN_ADVANCE",
      message: `Bookings can be made up to ${customerDiscoveryConfig.maximumAdvanceBookingDays} days in advance.`,
    };
  }
  return bookingDate;
}

const cancellationReasonFromNotes = (notes: string | null | undefined) =>
  notes?.split("\n").find((line) => line.startsWith("Cancellation reason: "))?.slice("Cancellation reason: ".length) ?? null;

const calculateBookingSubtotal = (items: BookingPriceItem[]) =>
  items.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity ?? 1), 0);

const ONLINE_PAYMENT_EXPIRY_MS = 15 * 60_000;
const roundCurrency = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;
const paymentStatusFor = (totalPaid: number, finalAmount: number) =>
  totalPaid >= finalAmount ? 'COMPLETED' : totalPaid > 0 ? 'PARTIALLY_PAID' : 'PENDING';

async function lockBooking(tx: Prisma.TransactionClient, bookingId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`,
  );
  if (!rows.length) throw { status: 404, code: 'BOOKING_NOT_FOUND', message: 'Booking not found.' };
}

async function markStaffBusyForService(
  tx: Prisma.TransactionClient,
  staffId: string,
  actorId: string | undefined,
  now: Date,
) {
  const current = await tx.salonStaff.findUnique({
    where: { id: staffId },
    select: { availabilityStatus: true },
  });
  if (!current || current.availabilityStatus === StaffAvailabilityStatus.BUSY) return;
  await tx.salonStaff.update({
    where: { id: staffId },
    data: {
      availabilityStatus: StaffAvailabilityStatus.BUSY,
      availabilityStatusBeforeBusy: current.availabilityStatus,
      availabilityUpdatedAt: now,
    },
  });
  await tx.staffAvailabilityHistory.create({
    data: {
      staffId,
      previousStatus: current.availabilityStatus,
      status: StaffAvailabilityStatus.BUSY,
      changedById: actorId,
    },
  });
}

async function restoreStaffAvailabilityAfterService(
  tx: Prisma.TransactionClient,
  staffId: string,
  bookingId: string,
  actorId: string | undefined,
  now: Date,
) {
  const [current, activeService] = await Promise.all([
    tx.salonStaff.findUnique({
      where: { id: staffId },
      select: { availabilityStatus: true, availabilityStatusBeforeBusy: true },
    }),
    tx.booking.findFirst({
      where: {
        staffId,
        status: BookingStatus.IN_PROGRESS,
        id: { not: bookingId },
      },
      select: { id: true },
    }),
  ]);
  if (current?.availabilityStatus !== StaffAvailabilityStatus.BUSY || activeService) return;
  const restoredStatus = current.availabilityStatusBeforeBusy ?? StaffAvailabilityStatus.ACTIVE;
  await tx.salonStaff.update({
    where: { id: staffId },
    data: {
      availabilityStatus: restoredStatus,
      availabilityStatusBeforeBusy: null,
      availabilityUpdatedAt: now,
    },
  });
  await tx.staffAvailabilityHistory.create({
    data: {
      staffId,
      previousStatus: StaffAvailabilityStatus.BUSY,
      status: restoredStatus,
      changedById: actorId,
    },
  });
}

async function createOrReuseRazorpayOrder(
  tx: Prisma.TransactionClient,
  booking: { id: string; salonId: string; finalAmount: number; totalPaid: number },
  amount: number,
) {
  const normalizedAmount = roundCurrency(amount);
  const expiry = new Date(Date.now() - ONLINE_PAYMENT_EXPIRY_MS);
  const pendingPayments = await tx.payment.findMany({
    where: { bookingId: booking.id, method: PaymentMethod.RAZORPAY, status: PaymentStatus.PENDING },
    orderBy: { createdAt: 'desc' },
  });
  const reusable = pendingPayments.find((payment) =>
    payment.createdAt >= expiry && roundCurrency(payment.amount) === normalizedAmount && payment.transactionId);
  const { client, config } = await createRazorpayClient();
  if (reusable) {
    const superseded = pendingPayments.filter((payment) => payment.id !== reusable.id);
    if (superseded.length) {
      await tx.payment.updateMany({
        where: { id: { in: superseded.map(({ id }) => id) }, status: PaymentStatus.PENDING },
        data: {
          status: PaymentStatus.FAILED,
          failureReason: 'Razorpay order was superseded by a newer payment order',
        },
      });
    }
    return {
      payment: reusable,
      checkout: {
        keyId: config.keyId,
        orderId: reusable.transactionId!,
        amount: Math.round(normalizedAmount * 100),
        currency: 'INR',
      },
    };
  }

  if (pendingPayments.length) {
    await tx.payment.updateMany({
      where: { id: { in: pendingPayments.map(({ id }) => id) }, status: PaymentStatus.PENDING },
      data: {
        status: PaymentStatus.FAILED,
        failureReason: 'Razorpay order expired or was superseded by a changed booking balance',
      },
    });
  }

  const paise = Math.round(normalizedAmount * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0) {
    throw { status: 400, code: 'INVALID_PAYMENT_AMOUNT', message: 'Payment amount must be a positive amount with at most two decimal places.' };
  }
  let order;
  try {
    order = await client.orders.create({
      amount: paise,
      currency: 'INR',
      receipt: `booking_${booking.id.replace(/-/g, '')}`,
      notes: { bookingId: booking.id, salonId: booking.salonId, environment: config.environment },
    });
  } catch (error) {
    throw {
      status: 502,
      code: 'RAZORPAY_ORDER_CREATION_FAILED',
      message: 'Razorpay could not create the payment order.',
      cause: error,
    };
  }
  const payment = await tx.payment.create({
    data: {
      bookingId: booking.id,
      amount: normalizedAmount,
      method: PaymentMethod.RAZORPAY,
      paymentMode: BillingPaymentMode.ONLINE,
      status: PaymentStatus.PENDING,
      transactionId: order.id,
    },
  });
  return {
    payment,
    checkout: { keyId: config.keyId, orderId: order.id, amount: order.amount, currency: order.currency },
  };
}

async function refundWalletPayment(bookingId: string, paymentId: string, customerId: string, amount: number) {
  const referenceType = 'BOOKING_REFUND';
  const existing = await prisma.walletTransaction.findFirst({
    where: { referenceType, referenceId: paymentId, type: 'REFUND', status: 'COMPLETED' },
  });
  if (existing) return existing;

  try {
    return await prisma.$transaction(async (tx) => {
      await lockBooking(tx, bookingId);
      const current = await tx.payment.findUnique({
        where: { id: paymentId },
        select: { id: true, bookingId: true, amount: true, status: true },
      });
      if (!current
        || current.bookingId !== bookingId
        || (current.status !== PaymentStatus.COMPLETED && current.status !== PaymentStatus.REFUNDED)) {
        throw { status: 409, code: 'WALLET_REFUND_NOT_AVAILABLE', message: 'The wallet payment is no longer refundable.' };
      }
      const duplicate = await tx.walletTransaction.findFirst({
        where: { referenceType, referenceId: paymentId, type: 'REFUND', status: 'COMPLETED' },
      });
      if (duplicate) return duplicate;
      const wallet = await tx.customerWallet.upsert({
        where: { customerId },
        update: {},
        create: { customerId, balance: 0 },
      });
      const previousBalance = roundCurrency(Number(wallet.balance ?? 0));
      const updatedBalance = roundCurrency(previousBalance + amount);
      await tx.customerWallet.update({
        where: { id: wallet.id },
        data: { balance: updatedBalance },
      });
      const transaction = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          customerId,
          type: 'REFUND',
          amount,
          previousBalance,
          updatedBalance,
          paymentMethod: 'WALLET',
          referenceType,
          referenceId: paymentId,
          description: 'Booking cancellation refund',
          status: 'COMPLETED',
        },
      });
      await tx.payment.update({ where: { id: paymentId }, data: { status: PaymentStatus.REFUNDED } });
      await tx.$executeRaw(Prisma.sql`
        UPDATE "Booking"
        SET "totalPaid" = GREATEST(0, "totalPaid" - ${amount})
        WHERE "id" = ${bookingId}
      `);
      return transaction;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if ((error as { code?: string })?.code !== 'P2002') throw error;
    const duplicate = await prisma.walletTransaction.findFirst({
      where: { referenceType, referenceId: paymentId, type: 'REFUND', status: 'COMPLETED' },
    });
    if (!duplicate) throw error;
    return duplicate;
  }
}

async function refundBookingPayments(booking: { id: string; customerId: string }, actorId: string) {
  const payments = await prisma.payment.findMany({
    where: {
      bookingId: booking.id,
      method: { in: [PaymentMethod.RAZORPAY, PaymentMethod.WALLET] },
      status: { in: [PaymentStatus.COMPLETED, PaymentStatus.REFUNDED] },
    },
    orderBy: { createdAt: 'asc' },
    include: {
      refunds: {
        where: { status: { not: 'FAILED' } },
        select: { id: true, amount: true, status: true, failureReason: true },
      },
    },
  });
  const refunds = [];
  for (const payment of payments) {
    if (payment.method === PaymentMethod.WALLET) {
      const existing = await prisma.walletTransaction.findFirst({
        where: { referenceType: 'BOOKING_REFUND', referenceId: payment.id, type: 'REFUND', status: 'COMPLETED' },
      });
      if (existing) {
        refunds.push({ paymentId: payment.id, method: PaymentMethod.WALLET, destination: 'ZippCash', amount: existing.amount, status: 'PROCESSED' });
        continue;
      }
      const refund = await refundWalletPayment(booking.id, payment.id, booking.customerId, roundCurrency(payment.amount));
      refunds.push({ paymentId: payment.id, method: PaymentMethod.WALLET, destination: 'ZippCash', amount: refund.amount, status: 'PROCESSED' });
      continue;
    }

    const idempotencyKey = `cancel:${booking.id}:${payment.id}`;
    const amountAlreadyReserved = roundCurrency(payment.refunds.reduce(
      (sum, existing) => sum + Number(existing.amount),
      0,
    ));
    const pendingRefund = payment.refunds.find((existing) => existing.status === 'PENDING');
    const refundableAmount = Math.max(0, roundCurrency(Number(payment.amount) - amountAlreadyReserved));
    if (pendingRefund) {
      refunds.push({
        paymentId: payment.id,
        method: PaymentMethod.RAZORPAY,
        destination: 'Original payment source',
        amount: Number(pendingRefund.amount),
        status: 'PENDING',
        refundId: pendingRefund.id,
        failureReason: pendingRefund.failureReason,
      });
      continue;
    }
    if (refundableAmount === 0) {
      refunds.push({
        paymentId: payment.id,
        method: PaymentMethod.RAZORPAY,
        destination: 'Original payment source',
        amount: amountAlreadyReserved,
        status: 'PROCESSED',
      });
      continue;
    }
    try {
      const refund = await createRazorpayRefund({
        paymentReference: payment.id,
        amount: refundableAmount,
        reason: 'Booking cancellation',
        idempotencyKey,
        actorId,
      });
      refunds.push({
        paymentId: payment.id,
        method: PaymentMethod.RAZORPAY,
        destination: 'Original payment source',
        amount: Number(refund.refundAmount),
        status: refund.status,
        refundId: refund.id,
        failureReason: refund.failureReason,
      });
    } catch (error) {
      const existing = await prisma.paymentRefund.findUnique({
        where: { idempotencyKey },
        select: { id: true, amount: true, status: true, failureReason: true },
      });
      console.error('booking_cancellation_razorpay_refund_error', {
        bookingId: booking.id,
        paymentId: payment.id,
        code: (error as { code?: string })?.code,
      });
      refunds.push({
        paymentId: payment.id,
        method: PaymentMethod.RAZORPAY,
        destination: 'Original payment source',
        amount: Number(existing?.amount ?? 0),
        status: existing?.status ?? 'FAILED',
        refundId: existing?.id,
        failureReason: existing?.failureReason ?? (error as { message?: string })?.message ?? 'Refund request failed.',
      });
    }
  }
  return refunds;
}

async function completeRazorpayOrder(orderId: string, paymentId: string) {
  if (!orderId || !paymentId) {
    throw { status: 400, code: 'INVALID_RAZORPAY_PAYMENT', message: 'Razorpay order and payment IDs are required.' };
  }
  const initialPayment = await prisma.payment.findFirst({
    where: {
      method: PaymentMethod.RAZORPAY,
      bookingId: { not: null },
      OR: [
        { gatewayOrderId: orderId },
        { gatewayPaymentId: paymentId },
        { transactionId: { in: [orderId, paymentId] } },
      ],
    },
    select: { id: true, bookingId: true },
  });
  if (!initialPayment?.bookingId) {
    throw { status: 404, code: 'BOOKING_PAYMENT_NOT_FOUND', message: 'Booking payment transaction not found.' };
  }
  const updatedPayment = await paymentService.completePayment(initialPayment.id, { id: paymentId, order_id: orderId, status: "captured" });
  const booking = await prisma.booking.findUnique({
    where: { id: initialPayment.bookingId },
    select: { id: true, finalAmount: true, totalPaid: true, status: true },
  });
  return {
    payment: updatedPayment,
    booking: {
      id: booking!.id,
      finalAmount: booking!.finalAmount,
      totalPaid: booking!.totalPaid,
      remainingAmount: Math.max(0, roundCurrency(booking!.finalAmount - booking!.totalPaid)),
      paymentStatus: paymentStatusFor(booking!.totalPaid, booking!.finalAmount),
      status: booking!.status,
    },
  };
}

async function cancelBookingInTransaction(
  tx: Prisma.TransactionClient,
  bookingId: string,
  reason: string | undefined,
  actorId?: string,
) {
  await lockBooking(tx, bookingId);
  const current = await tx.booking.findUnique({
    where: { id: bookingId },
    select: { notes: true, status: true },
  });
  if (!current) throw { status: 404, code: 'BOOKING_NOT_FOUND', message: 'Booking not found.' };
  const reasonNote = reason?.trim() && !cancellationReasonFromNotes(current.notes)
    ? `Cancellation reason: ${reason.trim()}`
    : undefined;
  const notes = reasonNote
    ? [current.notes?.trim(), reasonNote].filter(Boolean).join('\n')
    : current.notes;
  const booking = current.status === BookingStatus.CANCELLED
    ? reasonNote
      ? await tx.booking.update({ where: { id: bookingId }, data: { notes } })
      : await tx.booking.findUnique({ where: { id: bookingId } })
    : await tx.booking.update({
      where: { id: bookingId },
      data: { status: BookingStatus.CANCELLED, ...(reasonNote ? { notes } : {}) },
    });
  if (!booking) throw { status: 404, code: 'BOOKING_NOT_FOUND', message: 'Booking not found.' };
  await tx.couponRedemption.updateMany({
    where: { bookingId, status: "APPLIED" },
    data: { status: "CANCELLED" },
  });
  await tx.payment.updateMany({
    where: { bookingId, method: PaymentMethod.RAZORPAY, status: PaymentStatus.PENDING },
    data: { status: PaymentStatus.FAILED, failureReason: 'Booking was cancelled before online payment completed' },
  });
  await cancelBookingFinance(bookingId, tx);
  await syncBookingInventoryConsumption(tx, bookingId, false, actorId, { discardDraft: true });
  return booking;
}

type StaffBookingCandidate = {
  id: string;
  salonId: string;
  isActive: boolean;
  availabilityStatus?: string;
  availabilityStatusBeforeBusy?: string | null;
  slotBlocks?: Array<{ startTime: string; endTime: string }>;
  attendances?: Array<{ status: string; checkOutTime: Date | null }>;
  staffProfile: {
    employmentStatus: string;
    serviceAssignments: Array<{ serviceId: string }>;
    workingSchedule: {
      workingDays: string[];
      weeklyOffDays: string[];
      shiftStartTime: string | null;
      shiftEndTime: string | null;
      breakStartTime: string | null;
      breakEndTime: string | null;
      appointmentAvailability: boolean;
      isActive: boolean;
      maximumDailyBookings: number | null;
    } | null;
  } | null;
};

const staffHasAvailability = async (
  db: Prisma.TransactionClient | typeof prisma,
  candidate: StaffBookingCandidate,
  bookingDate: Date,
  durationMinutes: number,
  serviceIds: string[],
  conflictBookings?: Array<{
    id?: string;
    staffId: string | null;
    status?: string;
    bookingDate: Date;
    services: Array<{
      quantity: number;
      service: { baseDuration: number } | null;
      combo: { duration: number } | null;
    }>;
  }>,
  excludeBookingId?: string,
) => {
  const endAt = new Date(bookingDate.getTime() + durationMinutes * 60_000);
  const localDate = getLocalDateTimeParts(bookingDate, customerDiscoveryConfig.timeZone).date;
  const localStart = getLocalDateTimeParts(bookingDate, customerDiscoveryConfig.timeZone);
  const localEnd = getLocalDateTimeParts(endAt, customerDiscoveryConfig.timeZone);
  if (localEnd.date !== localDate) return false;
  const { start: dayStart, end: dayEnd } = getLocalDateBounds(localDate, customerDiscoveryConfig.timeZone);
  const bookings = conflictBookings ?? await db.booking.findMany({
    where: {
      staffId: candidate.id,
      ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
      bookingDate: { gte: new Date(dayStart.getTime() - 24 * 60 * 60_000), lt: dayEnd },
      status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
    },
    select: {
      id: true,
      staffId: true,
      status: true,
      bookingDate: true,
      createdAt: true,
      totalPaid: true,
      services: { select: { quantity: true, service: { select: { baseDuration: true } }, combo: { select: { duration: true } } } },
    },
  });
  return Boolean(findAvailablePublicStaff(
    [candidate],
    serviceIds,
    localStart.weekday,
    bookingDate,
    endAt,
    bookings,
    localStart.time,
    localEnd.time,
    dayStart,
    dayEnd,
  ));
};

const isBookingAdmin = (roles: string[]) => roles.includes('ADMIN') || roles.includes('SUPER_ADMIN');
const bookingStatusTransitions: Record<BookingStatus, readonly BookingStatus[]> = {
  [BookingStatus.PENDING]: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CANCELLED, BookingStatus.NO_SHOW],
  [BookingStatus.CONFIRMED]: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.DONE, BookingStatus.CANCELLED, BookingStatus.NO_SHOW],
  [BookingStatus.CHECKED_IN]: [BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS, BookingStatus.DONE, BookingStatus.CANCELLED, BookingStatus.NO_SHOW],
  [BookingStatus.IN_PROGRESS]: [BookingStatus.IN_PROGRESS, BookingStatus.DONE, BookingStatus.CANCELLED, BookingStatus.NO_SHOW],
  [BookingStatus.DONE]: [BookingStatus.DONE],
  [BookingStatus.CANCELLED]: [BookingStatus.CANCELLED],
  [BookingStatus.NO_SHOW]: [BookingStatus.NO_SHOW],
};
const bookingStatuses = Object.values(BookingStatus) as string[];
const paymentStatuses = Object.values(PaymentStatus) as string[];
const bookingSortFields = new Set(['bookingDate', 'createdAt', 'updatedAt', 'finalAmount', 'status']);

function assertBookingWorkingHours(
  salonTimings: unknown,
  branchTimings: unknown,
  branchId: string | null | undefined,
  bookingDate: Date,
  durationMinutes: number,
) {
  const isBranch = Boolean(branchId);
  const weekday = getLocalDateTimeParts(bookingDate, customerDiscoveryConfig.timeZone).weekday;
  const workingHours = getApplicableWorkingHoursForDay(salonTimings, isBranch ? branchTimings : undefined, weekday);
  const violation = getWorkingHoursViolation(
    workingHours,
    bookingDate,
    durationMinutes + customerDiscoveryConfig.bookingBufferMinutes,
    customerDiscoveryConfig.timeZone,
  );
  if (!violation) return;

  if (violation === 'SALON_CLOSED') {
    throw {
      status: 400,
      code: violation,
      message: isBranch ? 'The branch is closed on the selected date.' : 'The salon is closed on the selected date.',
    };
  }
  if (violation === 'WORKING_HOURS_NOT_CONFIGURED') {
    throw {
      status: 409,
      code: violation,
      message: isBranch
        ? 'Branch hours are not configured for the selected date. Update the branch schedule or choose another date.'
        : 'Salon hours are not configured for the selected date. Update salon hours or choose another date.',
    };
  }
  throw {
    status: 400,
    code: violation,
    message: isBranch
      ? 'The selected time is outside branch working hours.'
      : 'The selected time is outside salon working hours.',
  };
}

async function resolveBookingLocation(
  salonId: string,
  branchId: string | null | undefined,
  vendorId: string | undefined,
  actor?: BookingActor,
) {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: {
      id: true,
      parentId: true,
      ownerId: true,
      isActive: true,
      owner: { select: { id: true, isActive: true, roles: { select: { role: { select: { name: true } } } } } },
    },
  });
  if (!salon) throw { status: 404, code: 'SALON_NOT_FOUND', message: 'Salon not found' };
  if (salon.parentId || !salon.isActive) {
    throw { status: 400, code: 'INVALID_BOOKING_SALON', message: 'Select an active main Salon' };
  }
  if (!salon.owner.isActive || !salon.owner.roles.some(({ role }) => role.name === 'VENDOR')) {
    throw { status: 400, code: 'INVALID_VENDOR_SALON_RELATIONSHIP', message: 'The selected Salon does not belong to an active Vendor' };
  }

  const admin = actor ? isBookingAdmin(actor.roles) : false;
  const vendorUser = !admin && (actor ? isVendorUser(actor.roles) : false);
  if (admin && vendorId) {
    const vendor = await prisma.user.findFirst({
      where: { id: vendorId, isActive: true, roles: { some: { role: { name: 'VENDOR' } } } },
      select: { id: true },
    });
    if (!vendor) throw { status: 400, code: 'INVALID_VENDOR', message: 'Select an active Vendor' };
    if (vendor.id !== salon.ownerId) {
      throw { status: 400, code: 'INVALID_VENDOR_SALON_RELATIONSHIP', message: 'The selected Salon does not belong to the selected Vendor' };
    }
  }
  if (vendorUser && vendorId && vendorId !== actor!.userId) {
    throw { status: 403, code: 'VENDOR_ACCESS_DENIED', message: 'You cannot create or move a booking for another Vendor.' };
  }
  if (vendorUser && salon.ownerId !== actor!.userId) {
    throw { status: 403, code: 'SALON_ACCESS_DENIED', message: 'You do not have access to this salon.' };
  }
  if (actor && !admin && !vendorUser && !await hasSalonPermission(salonId, actor.userId, actor.roles)) {
    throw { status: 403, code: 'SALON_ACCESS_DENIED', message: 'You do not have access to this salon.' };
  }

  const branchModuleEnabled = admin || await isBranchModuleEnabledForSalon(salon.id);
  let branch: { id: string; parentId: string | null; isActive: boolean } | null = null;
  if (branchId) {
    branch = await prisma.salon.findUnique({
      where: { id: branchId },
      select: { id: true, parentId: true, isActive: true },
    });
    if (!branch || branch.parentId !== salon.id) {
      throw {
        status: admin || !vendorUser ? 400 : 403,
        code: admin || !vendorUser ? 'INVALID_SALON_BRANCH_RELATIONSHIP' : 'BRANCH_ACCESS_DENIED',
        message: admin || !vendorUser ? 'The selected Branch does not belong to the selected Salon' : 'You do not have access to this branch.',
      };
    }
    if (!branch.isActive) throw { status: 400, code: 'INACTIVE_BOOKING_BRANCH', message: 'The selected Branch is inactive' };
    if (actor && !admin && !vendorUser && !await hasSalonPermission(branch.id, actor.userId, actor.roles)) {
      throw { status: 403, code: 'BRANCH_ACCESS_DENIED', message: 'You do not have access to this branch.' };
    }
  }

  const branchSelection = admin
    ? undefined
    : await resolveBranchSelection(salon.ownerId, salon.id, branchModuleEnabled ? branch?.id : branchId);
  return {
    salonId: salon.id,
    branchId: branchSelection?.enabled ? branchSelection.branchId ?? null : branch?.id ?? null,
    branchModuleEnabled: branchSelection?.enabled ?? true,
    vendorId: salon.ownerId,
  };
}

async function validateBookingItemLocations(
  salonId: string,
  branchId: string | null,
  items: Array<{ serviceId?: string; comboId?: string }>,
  branchModuleEnabled = true,
) {
  const branchSalons = branchModuleEnabled
    ? branchId ? [branchId] : []
    : (await prisma.salon.findMany({ where: { parentId: salonId }, select: { id: true } })).map(({ id }) => id);
  const allowedSalonIds = [salonId, ...branchSalons];
  for (const item of items) {
    if (item.serviceId && item.comboId) {
      throw { status: 400, code: 'INVALID_BOOKING_ITEM', message: 'A booking item cannot reference both a Service and a Combo' };
    }

    if (item.serviceId) {
      const service = await prisma.service.findUnique({ where: { id: item.serviceId }, select: { salonId: true, isActive: true } });
      if (service && !service.isActive) {
        throw { status: 409, code: 'BOOKING_SERVICE_UNAVAILABLE', message: 'The selected Service is inactive and cannot be booked.' };
      }
      if (!service || !allowedSalonIds.includes(service.salonId)) {
        throw { status: 400, code: 'INVALID_BOOKING_SERVICE_SCOPE', message: 'The selected Service is not available at this Salon or Branch' };
      }
    }
    if (item.comboId) {
      const combo = await prisma.combo.findUnique({ where: { id: item.comboId }, select: { salonId: true, isActive: true } });
      if (combo && !combo.isActive) {
        throw { status: 409, code: 'BOOKING_COMBO_UNAVAILABLE', message: 'The selected Combo is inactive and cannot be booked.' };
      }
      if (!combo || !allowedSalonIds.includes(combo.salonId)) {
        throw { status: 400, code: 'INVALID_BOOKING_COMBO_SCOPE', message: 'The selected Combo is not available at this Salon or Branch' };
      }
    }
  }
}

export async function assertBookingAccess(bookingId: string, actor: BookingActor, action: string) {
  if (isBookingAdmin(actor.roles)) return;
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      salonId: true,
      salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } },
    },
  });
  if (!booking) throw { status: 404, message: 'Booking not found' };
  const vendorId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
  if (isVendorUser(actor.roles)) {
    if (vendorId !== actor.userId) throw { status: 404, message: 'Booking not found' };
    return;
  }
  if (!await hasSalonPermission(booking.salonId, actor.userId, actor.roles)) {
    throw { status: 403, code: 'BOOKING_ACCESS_DENIED', message: `You do not have permission to ${action} this booking.` };
  }
}

const bookingStatusAliases: Record<string, string> = {
  done: 'DONE',
  completed: 'DONE',
  complete: 'DONE',
  pending: 'PENDING',
  'pending-payment': 'PENDING',
  'pending_payment': 'PENDING',
  'pending payment': 'PENDING',
  confirmed: 'CONFIRMED',
  checkedin: 'CHECKED_IN',
  'checked-in': 'CHECKED_IN',
  'checked_in': 'CHECKED_IN',
  cancelled: 'CANCELLED',
  canceled: 'CANCELLED',
  'no-show': 'NO_SHOW',
  no_show: 'NO_SHOW',
  noshow: 'NO_SHOW',
  today: 'TODAY',
};

const paymentStatusAliases: Record<string, string> = {
  pending: 'PENDING',
  'pending-payment': 'PENDING',
  'pending_payment': 'PENDING',
  'pending payment': 'PENDING',
  completed: 'COMPLETED',
  complete: 'COMPLETED',
  failed: 'FAILED',
  refunded: 'REFUNDED',
};

export const bookingService = {
  async getAllBookings(salonId?: string, params: any = {}, ownerId?: string, exportAll = false, ownerIsVendor = false) {
    const normalizedSearch = normalizeFilterValue(params.search ?? params.q ?? '');
    const rawStatus = normalizeFilterValue(params.bookingStatus) ?? normalizeFilterValue(params.status);
    const normalizedStatus = rawStatus ? normalizeEnumToken(rawStatus, bookingStatusAliases) : undefined;
    const normalizedCustomerId = normalizeFilterValue(params.customerId);
    const normalizedStaffId = normalizeFilterValue(params.staffId);
    const normalizedVenueId = normalizeFilterValue(salonId && salonId !== 'all' ? salonId : params.salonId);
    const normalizedVendorId = ownerIsVendor ? undefined : normalizeFilterValue(params.vendorId);
    const normalizedBranchId = normalizeFilterValue(params.branchId);
    const normalizedServiceId = normalizeFilterValue(params.serviceId);
    const rawBookingSource = normalizeFilterValue(params.bookingSource ?? params.source);
    const normalizedBookingSource = rawBookingSource?.toUpperCase();
    const bookingSource = normalizedBookingSource === BookingSource.APP
      ? BookingSource.APP
      : normalizedBookingSource === BookingSource.WEB
        ? BookingSource.WEB
        : normalizedBookingSource === "DIRECT_LINK"
          ? "DIRECT_LINK" as BookingSource
          : normalizedBookingSource === "WHATSAPP"
            ? "WHATSAPP" as BookingSource
            : undefined;
    if (normalizedBookingSource && !bookingSource) {
      throw { status: 400, code: 'INVALID_BOOKING_SOURCE', message: 'Booking source must be APP, WEB, DIRECT_LINK, or WHATSAPP.' };
    }
    const normalizedCountry = normalizeFilterValue(params.country);
    const normalizedCity = normalizeFilterValue(params.city);
    const normalizedState = normalizeFilterValue(params.state);
    const bookingDateRaw = normalizeFilterValue(params.bookingDate);
    const startDateRaw = normalizeFilterValue(params.startDate ?? params.dateFrom);
    const endDateRaw = normalizeFilterValue(params.endDate ?? params.dateTo);
    const startDateObj = startDateRaw
      ? /^\d{4}-\d{2}-\d{2}$/.test(String(startDateRaw).trim())
        ? getLocalDateBounds(String(startDateRaw).trim(), customerDiscoveryConfig.timeZone).start
        : new Date(startDateRaw)
      : undefined;
    let endDateObj = endDateRaw
      ? /^\d{4}-\d{2}-\d{2}$/.test(String(endDateRaw).trim())
        ? new Date(getLocalDateBounds(String(endDateRaw).trim(), customerDiscoveryConfig.timeZone).end.getTime() - 1)
        : new Date(endDateRaw)
      : undefined;
    if ((startDateObj && Number.isNaN(startDateObj.getTime())) || (endDateObj && Number.isNaN(endDateObj.getTime()))) {
      throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date range.' };
    }
    if (startDateObj && endDateObj && startDateObj > endDateObj) {
      throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'The start date must be before the end date.' };
    }

    const { page, limit, skip } = normalizePagination(params.page, params.limit, { page: 1, limit: 10 });
    const requestedSortField = normalizeFilterValue(params.sortBy);
    const sortField = requestedSortField && bookingSortFields.has(requestedSortField) ? requestedSortField : 'createdAt';
    const sortOrder = String(params.sortOrder ?? 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
    if (requestedSortField && !bookingSortFields.has(requestedSortField)) {
      throw { status: 400, code: 'INVALID_BOOKING_SORT', message: 'The selected booking sort field is not supported.' };
    }
    if (normalizedStatus && normalizedStatus !== 'TODAY' && !bookingStatuses.includes(normalizedStatus)) {
      throw { status: 400, code: 'INVALID_BOOKING_STATUS', message: 'The selected booking status is not supported.' };
    }

    if (ownerId) {
      const allowedSalons = await prisma.salon.findMany({
        where: {
          OR: [
            { ownerId },
            { parent: { ownerId } },
          ],
        },
        select: { id: true, parentId: true, ownerId: true },
      });
      const allowedSalonIds = new Set(allowedSalons.map((salon) => salon.id));
      const allowedRootSalonIds = new Set(allowedSalons.filter((salon) => !salon.parentId).map((salon) => salon.id));

      if (normalizedVenueId && !allowedSalonIds.has(normalizedVenueId)) {
        throw Object.assign(new Error('You do not have access to this salon'), { status: 403, code: 'SALON_ACCESS_DENIED' });
      }

      if (normalizedBranchId) {
        const branch = await prisma.salon.findUnique({
          where: { id: normalizedBranchId },
          select: { id: true, parentId: true, ownerId: true },
        });

        if (!branch) {
          throw { status: 404, message: 'Branch not found' };
        }

        const branchAllowed = (!ownerIsVendor && branch.ownerId === ownerId) || (branch.parentId && allowedRootSalonIds.has(branch.parentId));
        if (!branchAllowed) {
          throw Object.assign(new Error('You do not have access to this branch'), { status: 403, code: 'BRANCH_ACCESS_DENIED' });
        }

        if (normalizedVenueId && branch.parentId && branch.parentId !== normalizedVenueId) {
          throw { status: 400, message: 'Selected branch does not belong to the selected salon' };
        }
      }
    }

    const searchTokens = normalizedSearch?.split(/\s+/).filter(Boolean) ?? [];
    const searchDigits = normalizedSearch?.replace(/\D/g, "") ?? "";
    const where: any = {
      ...(normalizedStatus && normalizedStatus !== 'TODAY' ? { status: normalizedStatus } : {}),
      ...(normalizedCustomerId ? { customerId: normalizedCustomerId } : {}),
      ...(normalizedStaffId ? { staffId: normalizedStaffId } : {}),
      ...(normalizedServiceId ? { services: { some: { serviceId: normalizedServiceId } } } : {}),
      ...(bookingSource ? { bookingSource } : {}),
      ...(normalizedSearch ? { OR: [
        { id: { contains: normalizedSearch, mode: 'insensitive' } },
        { customer: { AND: searchTokens.map((token) => ({ OR: [
          { firstName: { contains: token, mode: 'insensitive' } },
          { lastName: { contains: token, mode: 'insensitive' } },
        ] })) } },
        { customer: { email: { contains: normalizedSearch, mode: 'insensitive' } } },
        { customer: { phone: { contains: normalizedSearch } } },
        ...(searchDigits.length >= 3
          ? [{ customer: { phone: { contains: searchDigits.slice(-10) } } }]
          : []),
        { staff: { user: { firstName: { contains: normalizedSearch, mode: 'insensitive' } } } },
        { staff: { user: { lastName: { contains: normalizedSearch, mode: 'insensitive' } } } },
        { services: { some: { name: { contains: normalizedSearch, mode: 'insensitive' } } } },
      ] } : {}),
    };
    const bookingDateFilters: any[] = [];
    if (bookingDateRaw) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(bookingDateRaw)) {
        const { start, end } = getLocalDateBounds(bookingDateRaw, customerDiscoveryConfig.timeZone);
        bookingDateFilters.push({ bookingDate: { gte: start, lt: end } });
      } else {
        const exactBookingDate = new Date(bookingDateRaw);
        if (Number.isNaN(exactBookingDate.getTime())) {
          throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date.' };
        }
        bookingDateFilters.push({ bookingDate: { equals: exactBookingDate } });
      }
    }
    if (startDateObj || endDateObj) {
      bookingDateFilters.push({
        bookingDate: {
          ...(startDateObj && { gte: startDateObj }),
          ...(endDateObj && { lte: endDateObj }),
        },
      });
    }
    if (normalizedStatus === 'TODAY') {
      bookingDateFilters.push({
        bookingDate: {
          gte: new Date(new Date().setHours(0, 0, 0, 0)),
          lte: new Date(new Date().setHours(23, 59, 59, 999)),
        },
      });
    }
    if (bookingDateFilters.length === 1) where.bookingDate = bookingDateFilters[0].bookingDate;
    if (bookingDateFilters.length > 1) where.AND = bookingDateFilters;

    if (normalizedBranchId) {
      where.branchId = normalizedBranchId;
    } else if (normalizedVenueId) {
      const venue = await prisma.salon.findUnique({
        where: { id: normalizedVenueId },
        select: { id: true, parentId: true },
      });
      if (venue?.parentId) {
        where.branchId = venue.id;
      } else {
        where.salonId = venue ? venue.id : normalizedVenueId;
      }
    }

    if (ownerId) {
      where.AND = [
        ...(where.AND ?? []),
        {
          OR: [
            { salon: { ownerId } },
            { salon: { parent: { ownerId } } },
            ...(!ownerIsVendor ? [{ branch: { ownerId } }] : []),
          ],
        },
      ];
    }

    if (normalizedCountry || normalizedCity || normalizedState || normalizedVendorId) {
      where.AND = [
        ...(where.AND ?? []),
        {
          salon: {
            ...(normalizedVendorId ? { OR: [{ ownerId: normalizedVendorId }, { parent: { ownerId: normalizedVendorId } }] } : {}),
            ...((normalizedCountry || normalizedCity || normalizedState) ? { address: { ...(normalizedCountry && { country: { equals: normalizedCountry, mode: 'insensitive' } }), ...(normalizedCity && { city: { equals: normalizedCity, mode: 'insensitive' } }), ...(normalizedState && { state: { equals: normalizedState, mode: 'insensitive' } }) } } : {}),
          },
        },
      ];
    }

    for (const [fromKey, toKey, field] of [
      ['createdFrom', 'createdTo', 'createdAt'],
      ['updatedFrom', 'updatedTo', 'updatedAt'],
    ] as const) {
      const from = params[fromKey] ? new Date(params[fromKey]) : undefined;
      let to = params[toKey] ? new Date(params[toKey]) : undefined;
      if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
        throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date range.' };
      }
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(params[toKey]).trim())) {
        to = new Date(to.getTime() + 24 * 60 * 60 * 1000 - 1);
      }
      if (from && to && from > to) {
        throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'The start date must be before the end date.' };
      }
      if (from || to) where[field] = { ...(from && { gte: from }), ...(to && { lte: to }) };
    }
    if (params.paymentStatus) {
      const rawPaymentStatus = normalizeFilterValue(params.paymentStatus);
      const paymentStatus = rawPaymentStatus ? normalizeEnumToken(rawPaymentStatus, paymentStatusAliases) : undefined;
      if (paymentStatus && !paymentStatuses.includes(paymentStatus)) {
        throw { status: 400, code: 'INVALID_PAYMENT_STATUS', message: 'The selected payment status is not supported.' };
      }
      if (paymentStatus) where.payments = { some: { status: paymentStatus } };
    }

    // Prepare scoped stats filter (reflects salon, branch, vendor scope before status/date/pagination filtering)
    const statsScope: any = {};
    if (where.salonId) statsScope.salonId = where.salonId;
    if (where.branchId) statsScope.branchId = where.branchId;
    if (where.salon) statsScope.salon = where.salon;
    if (where.AND) statsScope.AND = where.AND;

    const sortOrderBy: Prisma.BookingOrderByWithRelationInput = (() => {
      switch (sortField) {
        case 'bookingDate': return { bookingDate: sortOrder };
        case 'createdAt': return { createdAt: sortOrder };
        case 'updatedAt': return { updatedAt: sortOrder };
        case 'finalAmount': return { finalAmount: sortOrder };
        case 'status': return { status: sortOrder };
        default: return { bookingDate: sortOrder };
      }
    })();
    const orderBy: Prisma.BookingOrderByWithRelationInput[] = sortField === 'createdAt'
      ? [sortOrderBy, { id: sortOrder }]
      : sortField === 'bookingDate'
        ? [sortOrderBy, { createdAt: sortOrder }, { id: sortOrder }]
        : [sortOrderBy, { bookingDate: sortOrder }, { createdAt: sortOrder }, { id: sortOrder }];

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const [bookings, total, todayBookings, pendingCount, completedCount, unpaidAmounts] = await Promise.all([
      prisma.booking.findMany({
        where,
        include: {
          salon: { select: { id: true, name: true, parentId: true, owner: { select: { id: true, firstName: true, lastName: true } }, parent: { select: { id: true, name: true, owner: { select: { id: true, firstName: true, lastName: true } } } } } },
          branch: { select: { id: true, name: true, parentId: true } },
          customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, gender: true } },
          staff: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
          services: {
            include: {
              service: { select: { baseDuration: true } },
              combo: { select: { duration: true } },
            },
          },
        },
        ...(exportAll ? {} : { skip, take: limit }),
        orderBy,
      }),
      prisma.booking.count({ where }),
      prisma.booking.count({
        where: { ...statsScope, bookingDate: { gte: todayStart, lte: todayEnd } }
      }),
      prisma.booking.count({
        where: { ...statsScope, status: 'PENDING' }
      }),
      prisma.booking.count({
        where: { ...statsScope, status: 'DONE' }
      }),
      prisma.booking.aggregate({
        where: {
          ...statsScope,
          status: { not: 'CANCELLED' },
          totalPaid: { lt: prisma.booking.fields.finalAmount },
        },
        _sum: { finalAmount: true, totalPaid: true },
      }),
    ]);

    const pendingPayment = Number(
      Math.max(Number(unpaidAmounts._sum.finalAmount ?? 0) - Number(unpaidAmounts._sum.totalPaid ?? 0), 0).toFixed(2)
    );

    return {
      bookings: bookings.map((booking) => ({
        ...booking,
        customer: bookingCustomerView(booking.customer, booking.guestBooking),
        ...getBookingAppointmentTimeFields(booking),
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        pages: Math.ceil(total / limit),
      },
      stats: {
        todayBookings,
        pending: pendingCount,
        completed: completedCount,
        pendingPayment,
      },
    };
  },

  async getBookingFilterOptions(actor: BookingActor, params: any = {}) {
    const admin = isBookingAdmin(actor.roles);
    const vendor = !admin && isVendorUser(actor.roles);
    const selectedVendorId = admin
      ? normalizeFilterValue(params.vendorId)
      : vendor ? actor.userId : undefined;
    const selectedSalonId = normalizeFilterValue(params.salonId);
    const selectedBranchId = normalizeFilterValue(params.branchId);
    const selectedStaffId = normalizeFilterValue(params.staffId);
    const selectedServiceId = normalizeFilterValue(params.serviceId);
    const selectedStatus = normalizeFilterValue(params.status);
    const selectedPaymentStatus = normalizeFilterValue(params.paymentStatus);
    const search = normalizeFilterValue(params.search);
    const { page, limit, skip } = normalizePagination(params.page, params.limit, { page: 1, limit: 100 });

    if (selectedVendorId) {
      const validVendor = await prisma.user.findFirst({
        where: {
          id: selectedVendorId,
          isActive: true,
          roles: { some: { role: { name: { contains: 'VENDOR', mode: 'insensitive' } } } },
        },
        select: { id: true },
      });
      if (!validVendor) throw { status: 400, code: 'INVALID_VENDOR', message: 'Select an active Vendor.' };
    }

    const rootSalonWhere: any = { parentId: null };
    if (selectedVendorId) rootSalonWhere.ownerId = selectedVendorId;
    if (!admin && !vendor) {
      rootSalonWhere.OR = [
        { ownerId: actor.userId },
        { staff: { some: { userId: actor.userId, isActive: true } } },
      ];
    }
    const rootSalons = await prisma.salon.findMany({
      where: rootSalonWhere,
      select: { id: true, name: true, ownerId: true },
      orderBy: { name: 'asc' },
    });
    const rootSalonIds = rootSalons.map(({ id }) => id);
    if (selectedSalonId && !rootSalonIds.includes(selectedSalonId)) {
      throw { status: 403, code: 'SALON_ACCESS_DENIED', message: 'The selected Salon is outside your booking scope.' };
    }

    const branchWhere: any = {
      parentId: { in: selectedSalonId ? [selectedSalonId] : rootSalonIds },
      isActive: true,
    };
    if (selectedSalonId && selectedBranchId) branchWhere.id = selectedBranchId;
    const branches = rootSalonIds.length
      ? await prisma.salon.findMany({ where: branchWhere, select: { id: true, name: true, parentId: true }, orderBy: { name: 'asc' } })
      : [];
    if (selectedBranchId && !branches.some(({ id }) => id === selectedBranchId)) {
      throw { status: 403, code: 'BRANCH_ACCESS_DENIED', message: 'The selected Branch is outside your booking scope.' };
    }

    const locationIds = selectedBranchId
      ? [selectedBranchId]
      : selectedSalonId
        ? [selectedSalonId, ...branches.filter(({ parentId }) => parentId === selectedSalonId).map(({ id }) => id)]
        : [...rootSalonIds, ...branches.map(({ id }) => id)];
    const bookingClauses: any[] = [];
    if (vendor) {
      bookingClauses.push({
        OR: [
          { salon: { ownerId: actor.userId } },
          { salon: { parent: { ownerId: actor.userId } } },
        ],
      });
    } else if (!admin) {
      bookingClauses.push({
        OR: [
          { salon: { ownerId: actor.userId } },
          { salon: { parent: { ownerId: actor.userId } } },
          { salon: { staff: { some: { userId: actor.userId, isActive: true } } } },
          { salon: { parent: { staff: { some: { userId: actor.userId, isActive: true } } } } },
        ],
      });
    } else if (selectedVendorId) {
      bookingClauses.push({ salon: { ownerId: selectedVendorId } });
    }

    if (selectedSalonId) bookingClauses.push({ salonId: selectedSalonId });
    if (selectedBranchId) bookingClauses.push({ branchId: selectedBranchId });
    if (selectedStaffId) bookingClauses.push({ staffId: selectedStaffId });
    if (selectedServiceId) bookingClauses.push({ services: { some: { serviceId: selectedServiceId } } });
    const source = normalizeFilterValue(params.bookingSource ?? params.source)?.toUpperCase();
    if (source && source !== BookingSource.APP && source !== BookingSource.WEB) {
      throw { status: 400, code: 'INVALID_BOOKING_SOURCE', message: 'Booking source must be APP or WEB.' };
    }
    if (source) bookingClauses.push({ bookingSource: source });
    if (selectedStatus) {
      const status = normalizeEnumToken(selectedStatus, bookingStatusAliases);
      if (!status || (status !== 'TODAY' && !bookingStatuses.includes(status))) {
        throw { status: 400, code: 'INVALID_BOOKING_STATUS', message: 'The selected booking status is not supported.' };
      }
      if (status === 'TODAY') {
        bookingClauses.push({
          bookingDate: {
            gte: new Date(new Date().setHours(0, 0, 0, 0)),
            lte: new Date(new Date().setHours(23, 59, 59, 999)),
          },
        });
      } else {
        bookingClauses.push({ status });
      }
    }
    if (selectedPaymentStatus) {
      const status = normalizeEnumToken(selectedPaymentStatus, paymentStatusAliases);
      if (!status || !paymentStatuses.includes(status)) {
        throw { status: 400, code: 'INVALID_PAYMENT_STATUS', message: 'The selected payment status is not supported.' };
      }
      bookingClauses.push({ payments: { some: { status } } });
    }
    const startRaw = normalizeFilterValue(params.startDate ?? params.dateFrom);
    const endRaw = normalizeFilterValue(params.endDate ?? params.dateTo);
    const start = startRaw ? new Date(startRaw) : undefined;
    let end = endRaw ? new Date(endRaw) : undefined;
    if ((start && Number.isNaN(start.getTime())) || (end && Number.isNaN(end.getTime()))) {
      throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date range.' };
    }
    if (end && /^\d{4}-\d{2}-\d{2}$/.test(String(endRaw))) end = new Date(end.getTime() + 86_400_000 - 1);
    if (start && end && start > end) {
      throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'The start date must be before the end date.' };
    }
    if (start || end) bookingClauses.push({ bookingDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } });
    for (const [fromKey, toKey, field] of [
      ['createdFrom', 'createdTo', 'createdAt'],
      ['updatedFrom', 'updatedTo', 'updatedAt'],
    ] as const) {
      const from = params[fromKey] ? new Date(params[fromKey]) : undefined;
      let to = params[toKey] ? new Date(params[toKey]) : undefined;
      if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
        throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date range.' };
      }
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(params[toKey]).trim())) {
        to = new Date(to.getTime() + 86_400_000 - 1);
      }
      if (from && to && from > to) {
        throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'The start date must be before the end date.' };
      }
      if (from || to) bookingClauses.push({ [field]: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } });
    }
    const scopedBookings = bookingClauses.length ? { AND: bookingClauses } : {};
    const vendorOptionsWhere: any = {
      isActive: true,
      roles: { some: { role: { name: { contains: 'VENDOR', mode: 'insensitive' } } } },
      ...(search ? { OR: [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ] } : {}),
    };
    const salonOptionsWhere: any = {
      id: { in: rootSalonIds },
      isActive: true,
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };
    const filteredBranches = branches
      .filter(({ parentId, name }) => (!selectedSalonId || parentId === selectedSalonId)
        && (!search || name.toLowerCase().includes(search.toLowerCase())));

    const [vendors, vendorTotal, salonOptions, salonTotal, staffOptions, serviceOptions, customers] = await Promise.all([
      admin
        ? prisma.user.findMany({
            where: vendorOptionsWhere,
            select: { id: true, firstName: true, lastName: true, email: true },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
            skip,
            take: limit,
          })
        : [],
      admin ? prisma.user.count({ where: vendorOptionsWhere }) : 0,
      prisma.salon.findMany({
        where: salonOptionsWhere,
        select: { id: true, name: true, ownerId: true },
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      prisma.salon.count({ where: salonOptionsWhere }),
      locationIds.length
        ? prisma.salonStaff.findMany({
            where: { salonId: { in: locationIds }, isActive: true, ...(search ? { user: { OR: [
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ] } } : {}) },
            select: { id: true, salonId: true, user: { select: { firstName: true, lastName: true } } },
            orderBy: { user: { firstName: 'asc' } },
            skip,
            take: limit,
          })
        : [],
      locationIds.length
        ? prisma.service.findMany({
            where: { salonId: { in: locationIds }, isActive: true, ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}) },
            select: { id: true, name: true, salonId: true },
            orderBy: { name: 'asc' },
            skip,
            take: limit,
          })
        : [],
      prisma.user.findMany({
        where: {
          customerBookings: { some: scopedBookings },
          ...(search ? { OR: [
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
          ] } : {}),
        },
        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      vendors: vendors.map(({ id, firstName, lastName, email }) => ({ id, name: `${firstName} ${lastName ?? ''}`.trim(), email })),
      salons: salonOptions,
      branches: filteredBranches.slice(skip, skip + limit),
      staff: staffOptions.map(({ id, salonId, user }) => ({ id, salonId, name: `${user.firstName} ${user.lastName ?? ''}`.trim() })),
      services: serviceOptions,
      customers: customers.map(({ id, firstName, lastName, email, phone }) => ({ id, name: `${firstName} ${lastName ?? ''}`.trim(), email, phone })),
      statuses: bookingStatuses,
      paymentStatuses,
      pagination: {
        page,
        limit,
        totals: { vendors: vendorTotal, salons: salonTotal, branches: filteredBranches.length },
      },
    };
  },

  async getBookingById(id: string, actor?: BookingActor) {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            countryCode: true,
            email: true,
            gender: true,
            dob: true,
            createdAt: true,
          },
        },
        staff: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                countryCode: true,
                email: true,
              },
            },
          },
        },
        services: {
          include: {
            service: true,
            combo: true,
          },
        },
        payments: true,
        salon: { include: { owner: { select: { id: true, firstName: true, lastName: true } }, parent: { select: { id: true, name: true, ownerId: true } } } },
        branch: { select: { id: true, name: true, parentId: true } },
      },
    });
    if (booking && actor && !isBookingAdmin(actor.roles)) {
      await assertBookingAccess(id, actor, 'view');
    }
    return booking ? {
      ...booking,
      customer: booking.customer
        ? { ...booking.customer, ...bookingCustomerView(booking.customer, booking.guestBooking) }
        : bookingCustomerView(null, booking.guestBooking),
      ...getBookingAppointmentTimeFields(booking),
    } : null;
  },

  async getBookingDetailById(id: string, actor: BookingActor, customerId?: string) {
    const booking = await prisma.booking.findFirst({
      where: { id, ...(customerId ? { customerId } : {}) },
      select: {
        id: true,
        bookingNumber: true,
        bookingDate: true,
        status: true,
        medium: true,
        bookingSource: true,
        totalAmount: true,
        discount: true,
        discountAmount: true,
        totalTaxAmount: true,
        finalAmount: true,
        totalPaid: true,
        notes: true,
        guestBooking: true,
        createdAt: true,
        updatedAt: true,
        customer: { select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true, gender: true } },
        salon: {
          select: {
            id: true,
            name: true,
            images: { take: 1, select: { url: true } },
            address: { select: { line1: true, line2: true, city: true, state: true, pincode: true, country: true, latitude: true, longitude: true } },
            contacts: { orderBy: { isPrimary: "desc" }, take: 1, select: { phone: true, countryCode: true } },
          },
        },
        branch: { select: { id: true, name: true } },
        staff: {
          select: {
            id: true,
            user: { select: { firstName: true, lastName: true } },
            staffProfile: { select: { profilePhotoUrl: true } },
          },
        },
        services: {
          select: {
            id: true,
            serviceId: true,
            comboId: true,
            name: true,
            price: true,
            quantity: true,
            staff: {
              select: {
                id: true,
                user: { select: { firstName: true, lastName: true } },
                staffProfile: { select: { profilePhotoUrl: true } },
              },
            },
            service: { select: { id: true, name: true, baseDuration: true } },
            combo: { select: { id: true, name: true, duration: true } },
          },
        },
        payments: {
          select: {
            id: true,
            method: true,
            transactionId: true,
            amount: true,
            status: true,
            completedAt: true,
            createdAt: true,
            refunds: {
              where: { status: 'PROCESSED' },
              select: { amount: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
        ...(customerId ? {
          reviews: {
            where: { customerId },
            select: { id: true, rating: true, comment: true, createdAt: true },
            take: 1,
          },
        } : {}),
        coupon: { select: { id: true, code: true, title: true } },
      },
    });
    if (booking && !customerId && !isBookingAdmin(actor.roles)) {
      try {
        await assertBookingAccess(id, actor, 'view');
      } catch (error) {
        if ((error as { status?: number }).status === 403) {
          throw { status: 404, message: "Booking not found" };
        }
        throw error;
      }
    }
    return booking ? {
      ...booking,
      customer: bookingCustomerView(booking.customer, booking.guestBooking),
      ...getBookingAppointmentTimeFields(booking),
    } : null;
  },

  async createBooking(
    salonId: string,
    payload: any,
    actor?: BookingActor,
    medium: BookingMedium = BookingMedium.ONLINE,
    requestId?: string,
  ) {
    const { 
      customerId, 
      customerData, 
      staffId, 
      branchId,
      bookingDate, 
      notes, 
      items, 
      discount = 0,
      coupon,
      payment 
    } = payload;
    if (!salonId) throw { status: 400, message: "Salon is required" };
    if (actor && payload.salonId && payload.salonId !== salonId) {
      const vendorUser = !isBookingAdmin(actor.roles) && isVendorUser(actor.roles);
      throw {
        status: vendorUser ? 403 : 400,
        code: vendorUser ? 'SALON_ACCESS_DENIED' : 'INVALID_BOOKING_SALON',
        message: vendorUser ? 'You do not have access to this salon.' : 'salonId must match the selected Salon path.',
      };
    }
    const location = actor
      ? await resolveBookingLocation(salonId, branchId, payload.vendorId, actor)
      : null;
    const effectiveSalonId = location?.salonId ?? salonId;
    const effectiveBranchId = location?.branchId ?? branchId ?? null;
    if (!bookingDate) throw { status: 400, message: "A valid booking date is required" };
    const bookingDateValue = validateFutureBookingDate(bookingDate);
    const bookingDay = getLocalDateTimeParts(bookingDateValue, customerDiscoveryConfig.timeZone).date;
    if (!Array.isArray(items) || items.length === 0) {
      throw { status: 400, message: "At least one service is required" };
    }
    if (location) await validateBookingItemLocations(effectiveSalonId, effectiveBranchId, items, location.branchModuleEnabled);
    if (items.some((item: any) => !item?.name
      || !Number.isFinite(Number(item.price))
      || Number(item.price) < 0
      || !Number.isInteger(Number(item.quantity ?? 1))
      || Number(item.quantity ?? 1) < 1)) {
      throw { status: 400, message: "Each booking service must include a name and valid non-negative price" };
    }
    if (Number(discount) < 0 || Number(discount) > 100 || !Number.isFinite(Number(discount))) {
      throw { status: 400, message: "Discount must be a number between 0 and 100" };
    }
    if (payment && (Number(payment.amount) < 0 || !Number.isFinite(Number(payment.amount)))) {
      throw { status: 400, message: "Payment amount must be a valid non-negative number" };
    }
    if (payment?.method === PaymentMethod.WALLET) {
      throw { status: 400, code: 'WALLET_PAYMENT_FLOW_REQUIRED', message: 'Wallet payments must use the authenticated customer booking payment endpoint.' };
    }
    if (payment && Number(payment.amount) > 0 && !Object.values(PaymentMethod).includes(payment.method)) {
      throw { status: 400, message: "A valid payment method is required when payment amount is greater than zero" };
    }

    const rawCustomerInput = payload.customer ?? customerData;
    const fullNameParts = typeof rawCustomerInput?.fullName === "string"
      ? rawCustomerInput.fullName.trim().split(/\s+/).filter(Boolean)
      : [];
    const customerInput = rawCustomerInput ? {
      ...rawCustomerInput,
      firstName: rawCustomerInput.firstName ?? fullNameParts[0],
      lastName: rawCustomerInput.lastName ?? (fullNameParts.slice(1).join(" ") || undefined),
      dob: rawCustomerInput.dob
        ? new Date(`${rawCustomerInput.dob}T00:00:00.000Z`)
        : dobFromAge(rawCustomerInput.age),
    } : undefined;
    const customerSource = payload.bookingSource === BookingSource.WHATSAPP
      ? "WHATSAPP"
      : actor
        ? "BOOKING"
        : "ONLINE";
    if (!customerId && !(customerInput?.mobile ?? customerInput?.phone)) {
      throw { status: 400, code: 'CUSTOMER_REQUIRED', message: "Customer ID or mobile number is required" };
    }

    const selectedStaffId = typeof staffId === "string" && !["ANY_AVAILABLE", "ANY"].includes(staffId.trim().toUpperCase())
      ? staffId
      : undefined;
    const branchModuleEnabled = location?.branchModuleEnabled ?? await isBranchModuleEnabledForSalon(effectiveSalonId);
    const branchSalonIds = branchModuleEnabled
      ? effectiveBranchId ? [effectiveBranchId] : []
      : (await prisma.salon.findMany({ where: { parentId: effectiveSalonId }, select: { id: true } })).map(({ id }) => id);
    const validStaffSalonIds = [effectiveSalonId, ...branchSalonIds];

    const [salon, branch, venue, salonVenue] = await Promise.all([
      location ? Promise.resolve({ id: location.salonId, isActive: true }) : prisma.salon.findUnique({ where: { id: salonId }, select: { id: true, isActive: true } }),
      location
        ? Promise.resolve(location.branchId ? { id: location.branchId, parentId: location.salonId, isActive: true } : null)
        : branchId ? prisma.salon.findUnique({ where: { id: branchId }, select: { id: true, parentId: true, isActive: true } }) : Promise.resolve(null),
      effectiveBranchId
        ? prisma.salon.findUnique({ where: { id: effectiveBranchId }, select: { timings: true } })
        : prisma.salon.findUnique({ where: { id: effectiveSalonId }, select: { timings: true } }),
      effectiveBranchId
        ? prisma.salon.findUnique({ where: { id: effectiveSalonId }, select: { timings: true } })
        : Promise.resolve(null),
    ]);
    if (!salon || !salon.isActive) throw { status: 404, message: "Salon not found or inactive" };
    if (effectiveBranchId && (!branch || !branch.isActive || branch.parentId !== effectiveSalonId)) throw { status: 400, message: "Selected branch does not belong to this salon" };

    const serviceIds = [...new Set(items.map((item: any) => item.serviceId).filter(Boolean))] as string[];
    const comboIds = [...new Set(items.map((item: any) => item.comboId).filter(Boolean))] as string[];
    const [serviceRows, comboRows, staffCandidates] = await Promise.all([
      prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { id: true, baseDuration: true } }),
      prisma.combo.findMany({ where: { id: { in: comboIds } }, select: { id: true, duration: true, items: { select: { serviceId: true } } } }),
      prisma.salonStaff.findMany({
        where: {
          salonId: { in: validStaffSalonIds },
          ...(selectedStaffId ? { id: selectedStaffId } : { isActive: true }),
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          salonId: true,
          isActive: true,
          availabilityStatus: true,
          availabilityStatusBeforeBusy: true,
          slotBlocks: {
            where: { date: new Date(`${bookingDay}T00:00:00.000Z`) },
            select: { startTime: true, endTime: true },
          },
          attendances: {
            where: { date: new Date(`${bookingDay}T00:00:00.000Z`) },
            select: { status: true, checkOutTime: true },
          },
          staffProfile: {
            select: {
              employmentStatus: true,
              serviceAssignments: { select: { serviceId: true } },
              workingSchedule: {
                select: {
                  workingDays: true,
                  weeklyOffDays: true,
                  shiftStartTime: true,
                  shiftEndTime: true,
                  breakStartTime: true,
                  breakEndTime: true,
                  appointmentAvailability: true,
                  isActive: true,
                  maximumDailyBookings: true,
                },
              },
            },
          },
        },
      }),
    ]);
    const durationByService = new Map(serviceRows.map((service) => [service.id, service.baseDuration]));
    const comboById = new Map(comboRows.map((combo) => [combo.id, combo]));
    const requiredServiceIds = [
      ...serviceIds,
      ...comboRows.flatMap((combo) => combo.items.map((item) => item.serviceId)),
    ];
    const durationMinutes = Math.max(1, items.reduce((sum: number, item: any) => {
      const duration = item.serviceId
        ? durationByService.get(item.serviceId) ?? customerDiscoveryConfig.bookingSlotIntervalMinutes
        : comboById.get(item.comboId)?.duration ?? customerDiscoveryConfig.bookingSlotIntervalMinutes;
      return sum + duration * Number(item.quantity ?? 1);
    }, 0));
    assertBookingWorkingHours(
      salonVenue?.timings ?? venue?.timings,
      effectiveBranchId ? venue?.timings : undefined,
      effectiveBranchId,
      bookingDateValue,
      durationMinutes,
    );

    const availableStaff: StaffBookingCandidate[] = [];
    if (selectedStaffId) {
      const selectedStaff = staffCandidates[0];
      if (!selectedStaff || !selectedStaff.isActive
        || (selectedStaff.staffProfile && selectedStaff.staffProfile.employmentStatus !== "ACTIVE")
        || !validStaffSalonIds.includes(selectedStaff.salonId)) {
        throw { status: 400, code: "INVALID_BOOKING_STAFF", message: "Selected staff member is inactive or does not belong to this salon." };
      }
      if (!await staffHasAvailability(prisma, selectedStaff, bookingDateValue, durationMinutes, requiredServiceIds)) {
        const assignments = selectedStaff.staffProfile?.serviceAssignments.map(({ serviceId }) => serviceId) ?? [];
        if (assignments.length && !requiredServiceIds.every((id) => assignments.includes(id))) {
          throw { status: 400, code: "STAFF_SERVICE_NOT_ASSIGNED", message: "Selected staff member is not assigned to every requested service." };
        }
        throw { status: 409, code: "STAFF_UNAVAILABLE", message: "Selected staff member is not available at the requested time." };
      }
      availableStaff.push(selectedStaff);
    } else {
      const { start: dayStart, end: dayEnd } = getLocalDateBounds(bookingDay, customerDiscoveryConfig.timeZone);
      const conflictBookings = staffCandidates.length
        ? await prisma.booking.findMany({
          where: {
            staffId: { in: staffCandidates.map((candidate) => candidate.id) },
            bookingDate: { gte: new Date(dayStart.getTime() - 24 * 60 * 60_000), lt: dayEnd },
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
          select: {
            id: true,
            staffId: true,
            status: true,
            bookingDate: true,
            createdAt: true,
            totalPaid: true,
            services: {
              select: {
                quantity: true,
                service: { select: { baseDuration: true } },
                combo: { select: { duration: true } },
              },
            },
          },
        })
        : [];
      for (const candidate of staffCandidates) {
        if (!candidate.isActive
          || (candidate.staffProfile && candidate.staffProfile.employmentStatus !== "ACTIVE")
          || !validStaffSalonIds.includes(candidate.salonId)) continue;
        if (await staffHasAvailability(prisma, candidate, bookingDateValue, durationMinutes, requiredServiceIds, conflictBookings)) {
          availableStaff.push(candidate);
        }
      }
      const hasActiveStaff = staffCandidates.some((candidate) =>
        candidate.isActive
        && candidate.availabilityStatus !== "INACTIVE"
        && candidate.availabilityStatus !== "OFFLINE"
        && !(candidate.availabilityStatus === "BUSY"
          && ["INACTIVE", "OFFLINE"].includes(candidate.availabilityStatusBeforeBusy ?? ""))
        && (!candidate.staffProfile || candidate.staffProfile.employmentStatus === "ACTIVE")
        && validStaffSalonIds.includes(candidate.salonId),
      );
      const customerBooking = medium === BookingMedium.APP || (!actor && medium === BookingMedium.ONLINE);
      if (!availableStaff.length && (hasActiveStaff || customerBooking)) {
        throw { status: 409, code: "NO_AVAILABLE_STAFF", message: "No active staff member is available for the selected services and time." };
      }
    }

    const totalAmount = calculateBookingSubtotal(items);
    const couponDiscount = coupon ? Number(coupon.discountAmount) : 0;
    const discountPercent = Number(discount);
    const amountPaid = (payment && payment.amount > 0) ? Number(payment.amount) : 0;

    const manualDiscountAmount = roundCurrency(totalAmount * discountPercent / 100);
    const discountAmount = roundCurrency(Math.min(totalAmount, manualDiscountAmount + couponDiscount));
    const gstVenue = await prisma.salon.findUnique({
      where: { id: effectiveBranchId ?? effectiveSalonId },
      select: { id: true, parentId: true },
    });
    const gstSalonId = gstVenue?.parentId ?? gstVenue?.id ?? effectiveSalonId;
    const gstConfig = await prisma.gSTConfiguration.findUnique({
      where: { salonId: gstSalonId },
      include: { salon: { include: { gstRates: { orderBy: { category: "asc" } } } } },
    });
    const gstEnabled = Boolean(gstConfig?.isEnabled);
    const gstRates = resolveConfiguredCategoryGstRates(gstConfig ? {
      gstPercentage: gstConfig.gstPercentage,
      applyToServices: gstConfig.applyToServices,
      applyToProducts: gstConfig.applyToProducts,
      rates: gstConfig.salon.gstRates,
    } : null, gstEnabled);
    const registeredState = gstConfig?.gstin?.slice(0, 2);
    const supplyState = gstConfig?.placeOfSupplyStateCode ?? registeredState;
    const taxType = registeredState && supplyState
      ? registeredState === supplyState ? "CGST_SGST" : "IGST"
      : "CGST_SGST";
    const gstTotals = calculateItemizedInvoiceTotals({
      items: (items as Array<{ price: number | string; quantity?: number }>).map((item) => ({
        itemType: "SERVICE",
        amountCents: Math.round(Number(item.price) * Number(item.quantity ?? 1) * 100),
        lineDiscountCents: 0,
      })),
      discountCents: Math.round(Math.min(totalAmount, manualDiscountAmount + couponDiscount) * 100),
      couponDiscountCents: Math.round(couponDiscount * 100),
      couponEligibleByItem: (items as unknown[]).map(() => true),
      serviceGstRate: gstRates.serviceGstRate,
      productGstRate: gstRates.productGstRate,
      taxType,
      pricingMode: gstConfig?.pricingMode === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE",
    });
    const taxableAmount = roundCurrency(Number(gstTotals.taxableAmount));
    const cgstAmount = roundCurrency(Number(gstTotals.cgst));
    const sgstAmount = roundCurrency(Number(gstTotals.sgst));
    const igstAmount = roundCurrency(Number(gstTotals.igst));
    const totalTaxAmount = roundCurrency(Number(gstTotals.totalGst));
    const finalAmount = roundCurrency(Number(gstTotals.grandTotal));
    if (amountPaid > finalAmount) throw { status: 400, message: "Payment amount cannot exceed the final booking amount" };

    let staff: StaffBookingCandidate | undefined;
    let lockKey = "";
    let locked = false;
    const lockCandidates: Array<StaffBookingCandidate | undefined> = availableStaff.length ? availableStaff : [undefined];
    for (const candidate of lockCandidates) {
      const candidateLockKey = candidate
        ? `lock:booking:staff:${candidate.id}:date:${bookingDay}`
        : `lock:booking:salon:${effectiveSalonId}:date:${bookingDay}`;
      if (await acquireLock(candidateLockKey, 10000)) {
        staff = candidate;
        lockKey = candidateLockKey;
        locked = true;
        break;
      }
    }
    if (!locked) {
      throw { status: 409, message: "This slot is currently being booked by another customer. Please try again." };
    }

    try {
      const createdBooking = await prisma.$transaction(async (tx) => {
        if (staff) {
          await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SalonStaff" WHERE "id" = ${staff.id} FOR UPDATE`);
        }
        const [currentVenue, currentSalonVenue, currentStaff, currentServices, currentCombos] = await Promise.all([
          tx.salon.findUnique({
            where: { id: effectiveBranchId ?? effectiveSalonId },
            select: { id: true, isActive: true, timings: true },
          }),
          effectiveBranchId
            ? tx.salon.findUnique({ where: { id: effectiveSalonId }, select: { timings: true } })
            : Promise.resolve(null),
          staff ? tx.salonStaff.findUnique({
            where: { id: staff.id },
            select: {
              id: true,
              salonId: true,
              isActive: true,
              availabilityStatus: true,
              availabilityStatusBeforeBusy: true,
              slotBlocks: {
                where: { date: new Date(`${bookingDay}T00:00:00.000Z`) },
                select: { startTime: true, endTime: true },
              },
              attendances: {
                where: { date: new Date(`${bookingDay}T00:00:00.000Z`) },
                select: { status: true, checkOutTime: true },
              },
              staffProfile: {
                select: {
                  employmentStatus: true,
                  serviceAssignments: { select: { serviceId: true } },
                  workingSchedule: {
                    select: {
                      workingDays: true,
                      weeklyOffDays: true,
                      shiftStartTime: true,
                      shiftEndTime: true,
                      breakStartTime: true,
                      breakEndTime: true,
                      appointmentAvailability: true,
                      isActive: true,
                      maximumDailyBookings: true,
                    },
                  },
                },
              },
            },
          }) : Promise.resolve(null),
          serviceIds.length
            ? tx.service.findMany({ where: { id: { in: serviceIds }, isActive: true }, select: { id: true, baseDuration: true } })
            : Promise.resolve([]),
          comboIds.length
            ? tx.combo.findMany({
              where: { id: { in: comboIds }, isActive: true },
              select: { id: true, duration: true, items: { select: { serviceId: true } } },
            })
            : Promise.resolve([]),
        ]);
        if (!currentVenue?.isActive || currentServices.length !== serviceIds.length || currentCombos.length !== comboIds.length) {
          throw { status: 409, code: "BOOKING_AVAILABILITY_CHANGED", message: "Booking details changed while saving. Refresh availability and try again." };
        }
        const currentServiceDurations = new Map(currentServices.map((service) => [service.id, service.baseDuration]));
        const currentComboDurations = new Map(currentCombos.map((combo) => [combo.id, combo]));
        const currentDurationMinutes = Math.max(1, items.reduce((sum: number, item: any) => {
          const itemDuration = item.serviceId
            ? currentServiceDurations.get(item.serviceId) ?? customerDiscoveryConfig.bookingSlotIntervalMinutes
            : currentComboDurations.get(item.comboId)?.duration ?? customerDiscoveryConfig.bookingSlotIntervalMinutes;
          return sum + itemDuration * Number(item.quantity ?? 1);
        }, 0));
        const currentRequiredServiceIds = [
          ...serviceIds,
          ...currentCombos.flatMap((combo) => combo.items.map((item) => item.serviceId)),
        ];
        assertBookingWorkingHours(
          currentSalonVenue?.timings ?? currentVenue.timings,
          effectiveBranchId ? currentVenue.timings : undefined,
          effectiveBranchId,
          bookingDateValue,
          currentDurationMinutes,
        );
        if (staff) {
          if (!currentStaff?.isActive
            || (currentStaff.staffProfile && currentStaff.staffProfile.employmentStatus !== "ACTIVE")
            || !await staffHasAvailability(tx, currentStaff, bookingDateValue, currentDurationMinutes, currentRequiredServiceIds)) {
            throw { status: 409, code: "STAFF_UNAVAILABLE", message: "The selected staff member is no longer available at the requested time." };
          }
          staff = currentStaff;
        }
        const { customer } = await resolveSalonCustomer(
          tx,
          effectiveSalonId,
          customerInput ? { ...customerInput, mobile: customerInput.mobile ?? customerInput.phone } : {},
          customerId,
          { requestId, source: customerSource },
        );
        const finalCustomerId = customer.id;
        const duplicateBooking = await tx.booking.findFirst({
          where: {
            salonId: effectiveSalonId,
            branchId: effectiveBranchId,
            customerId: finalCustomerId,
            bookingDate: bookingDateValue,
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
          select: { id: true },
        });
        if (duplicateBooking) {
          throw {
            status: 409,
            code: 'DUPLICATE_BOOKING_REQUEST',
            message: 'An active booking already exists for this customer at the selected date and time.',
          };
        }
        if (coupon) {
          await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Coupon" WHERE "id" = ${coupon.coupon.id} FOR UPDATE`);
          const currentCoupon = await tx.coupon.findUnique({
            where: { id: coupon.coupon.id },
            select: {
              isActive: true,
              startAt: true,
              endAt: true,
              usageLimit: true,
              usagePerCustomer: true,
              usagePerSalon: true,
              firstBookingOnly: true,
              customerEligibility: true,
              bookingTypes: true,
              paymentMethods: true,
              stackable: true,
            },
          });
          if (!currentCoupon || !currentCoupon.isActive || currentCoupon.startAt > new Date() || currentCoupon.endAt < new Date()) throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "Coupon is no longer applicable" };
          if (currentCoupon.bookingTypes.length && !currentCoupon.bookingTypes.includes(medium)) {
            throw { status: 400, code: "COUPON_BOOKING_TYPE_INELIGIBLE", message: "This coupon is not valid for this booking type." };
          }
          if (payment?.method && currentCoupon.paymentMethods.length && !currentCoupon.paymentMethods.includes(payment.method as PaymentMethod)) {
            throw { status: 400, code: "COUPON_PAYMENT_METHOD_INELIGIBLE", message: "This coupon is not valid for this payment method." };
          }
          if (manualDiscountAmount > 0 && !currentCoupon.stackable) {
            throw { status: 400, code: "COUPON_NOT_STACKABLE", message: "This coupon cannot be combined with another discount." };
          }
          if (currentCoupon.customerEligibility === "SELECTED_CUSTOMERS"
            && !await tx.couponCustomer.findUnique({ where: { couponId_customerId: { couponId: coupon.coupon.id, customerId: finalCustomerId } }, select: { couponId: true } })) {
            throw { status: 400, code: "COUPON_CUSTOMER_INELIGIBLE", message: "This coupon is not assigned to this customer." };
          }
          const [redemptions, customerRedemptions, invoices, customerInvoices] = await Promise.all([
            tx.couponRedemption.count({
              where: {
                couponId: coupon.coupon.id,
                status: { in: ["APPLIED", "REDEEMED"] },
                OR: [
                  { bookingId: null },
                  { booking: { is: { status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } } } },
                ],
              },
            }),
            tx.couponRedemption.count({
              where: {
                couponId: coupon.coupon.id,
                customerId: finalCustomerId,
                status: { in: ["APPLIED", "REDEEMED"] },
                OR: [
                  { bookingId: null },
                  { booking: { is: { status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } } } },
                ],
              },
            }),
            tx.billingInvoice.count({ where: { couponId: coupon.coupon.id, source: "INDEPENDENT", status: BillingInvoiceStatus.ISSUED } }),
            tx.billingInvoice.count({ where: { couponId: coupon.coupon.id, customerId: finalCustomerId, source: "INDEPENDENT", status: BillingInvoiceStatus.ISSUED } }),
          ]);
          const usage = redemptions + invoices;
          const customerUsage = customerRedemptions + customerInvoices;
          if (currentCoupon.usageLimit !== null && usage >= currentCoupon.usageLimit) throw { status: 400, code: "COUPON_USAGE_LIMIT", message: "Coupon usage limit reached" };
          if (currentCoupon.usagePerCustomer !== null && customerUsage >= currentCoupon.usagePerCustomer) throw { status: 400, code: "COUPON_CUSTOMER_LIMIT", message: "Coupon usage limit reached for this customer" };
          if (currentCoupon.usagePerSalon !== null) {
            const [salonRedemptions, salonInvoices] = await Promise.all([
              tx.couponRedemption.count({
                where: {
                  couponId: coupon.coupon.id,
                  status: { in: ["APPLIED", "REDEEMED"] },
                  booking: { is: { salonId: effectiveSalonId, status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } } },
                },
              }),
              tx.billingInvoice.count({
                where: { couponId: coupon.coupon.id, salonId: effectiveSalonId, source: "INDEPENDENT", status: BillingInvoiceStatus.ISSUED },
              }),
            ]);
            if (salonRedemptions + salonInvoices >= currentCoupon.usagePerSalon) {
              throw { status: 400, code: "COUPON_SALON_LIMIT", message: "This salon has reached the coupon usage limit." };
            }
          }
          if (currentCoupon.firstBookingOnly) {
            const priorBookings = await tx.booking.count({
              where: {
                customerId: finalCustomerId,
                status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
              },
            });
            const priorInvoices = await tx.billingInvoice.count({
              where: { customerId: finalCustomerId, status: BillingInvoiceStatus.ISSUED },
            });
            if (priorBookings + priorInvoices > 0) {
              throw { status: 400, code: "COUPON_CUSTOMER_INELIGIBLE", message: "This coupon is available for the customer's first booking only." };
            }
          }
          if (currentCoupon.customerEligibility === "NEW_CUSTOMERS" || currentCoupon.customerEligibility === "EXISTING_CUSTOMERS") {
            const [priorSalonBookings, priorSalonInvoices] = await Promise.all([
              tx.booking.count({
                where: {
                  customerId: finalCustomerId,
                  salonId: effectiveSalonId,
                  status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
                },
              }),
              tx.billingInvoice.count({
                where: { customerId: finalCustomerId, salonId: effectiveSalonId, status: BillingInvoiceStatus.ISSUED },
              }),
            ]);
            const isExistingCustomer = priorSalonBookings + priorSalonInvoices > 0;
            if ((currentCoupon.customerEligibility === "NEW_CUSTOMERS" && isExistingCustomer)
              || (currentCoupon.customerEligibility === "EXISTING_CUSTOMERS" && !isExistingCustomer)) {
              throw { status: 400, code: "COUPON_CUSTOMER_INELIGIBLE", message: "The customer does not meet this coupon's eligibility requirements." };
            }
          }
        }
        const booking = await tx.booking.create({
          data: {
            salonId: effectiveSalonId,
            branchId: effectiveBranchId,
            customerId: finalCustomerId,
            staffId: staff?.id ?? null,
            bookingDate: new Date(bookingDate),
            gstConfigurationId: gstEnabled ? gstConfig?.id ?? null : null,
            totalAmount,
            discount: discountPercent,
            discountAmount,
            taxableAmount,
            cgstAmount,
            sgstAmount,
            igstAmount,
            totalTaxAmount,
            finalAmount,
            totalPaid: amountPaid,
            notes,
            couponId: coupon?.coupon?.id ?? null,
            status: BookingStatus.CONFIRMED,
            medium,
            bookingSource: actor?.roles.includes("STAFF")
              ? BookingSource.STAFF_APP
              : actor?.roles.includes("VENDOR")
                ? BookingSource.FRONT_DESK
                : medium === BookingMedium.APP
                  ? BookingSource.APP
                  : medium === BookingMedium.ONLINE ? BookingSource.WEB : null,
            services: {
              create: items.map((item: any) => ({
                serviceId: item.serviceId,
                comboId: item.comboId,
                name: item.name,
                price: Number(item.price),
                quantity: Number(item.quantity ?? 1),
              })),
            },
          },
        });

        if (amountPaid > 0) {
          await tx.payment.create({
            data: {
              bookingId: booking.id,
              amount: amountPaid,
              method: payment.method as PaymentMethod,
              paymentMode: payment.method === PaymentMethod.RAZORPAY ? BillingPaymentMode.ONLINE : BillingPaymentMode.MANUAL,
              status: PaymentStatus.COMPLETED,
              completedAt: new Date(),
              transactionId: payment.transactionId,
            },
          });
        }
        await processReferralRewardsForCustomer(tx, finalCustomerId, "BOOKING_CREATED", Number(booking.finalAmount), amountPaid);
        await recordEligibleBookingFinance(tx, booking.id);
        if (coupon) await tx.couponRedemption.create({
          data: {
            couponId: coupon.coupon.id,
            customerId: finalCustomerId,
            bookingId: booking.id,
            amount: couponDiscount,
            discountType: coupon.coupon.discountType,
            discountValue: coupon.coupon.discountValue,
            eligibleSubtotal: coupon.eligibleSubtotal ?? coupon.subtotal ?? totalAmount,
            status: amountPaid >= finalAmount ? "REDEEMED" : "APPLIED",
            ...(amountPaid >= finalAmount ? { redeemedAt: new Date() } : { redeemedAt: null }),
          },
        });

        const createdBooking = await tx.booking.findUnique({
          where: { id: booking.id },
          include: {
            services: {
              include: {
                service: { select: { baseDuration: true } },
                combo: { select: { duration: true } },
              },
            },
            payments: true,
            staff: {
              select: {
                id: true,
                user: { select: { id: true, firstName: true, lastName: true } },
              },
            },
            customer: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                countryCode: true,
                gender: true,
                address: true,
              },
            },
            gstConfig: true,
            salon: { select: { id: true, name: true, owner: { select: { id: true, firstName: true, lastName: true } } } },
            branch: { select: { id: true, name: true, parentId: true } },
          },
        });
        if (!createdBooking) {
          throw { status: 500, code: 'BOOKING_RESPONSE_NOT_FOUND', message: 'Booking was saved but could not be loaded.' };
        }
        const completedPayments = roundCurrency(createdBooking.payments
          .filter((record) => record.status === PaymentStatus.COMPLETED)
          .reduce((sum, record) => sum + Number(record.amount), 0));
        const walletPaid = roundCurrency(createdBooking.payments
          .filter((record) => record.status === PaymentStatus.COMPLETED && record.method === PaymentMethod.WALLET)
          .reduce((sum, record) => sum + Number(record.amount), 0));
        const razorpayPaid = roundCurrency(createdBooking.payments
          .filter((record) => record.status === PaymentStatus.COMPLETED && record.method === PaymentMethod.RAZORPAY)
          .reduce((sum, record) => sum + Number(record.amount), 0));
        return {
          ...createdBooking,
          ...getBookingAppointmentTimeFields(createdBooking),
          bookingId: createdBooking.id,
          subtotal: createdBooking.totalAmount,
          discount: createdBooking.discountAmount,
          gstAmount: createdBooking.totalTaxAmount,
          totalPaid: completedPayments,
          walletPaid,
          razorpayPaid,
          remainingAmount: Math.max(0, roundCurrency(createdBooking.finalAmount - completedPayments)),
          paymentStatus: paymentStatusFor(completedPayments, createdBooking.finalAmount),
        };
      }, { isolationLevel: "Serializable" });
      await publishBookingSlotChange(createdBooking.id);
      return createdBooking;
    } finally {
      await releaseLock(lockKey);
    }
  },

  async updateBooking(id: string, payload: any, actor?: BookingActor) {
    const rescheduledDate = payload.bookingDate !== undefined
      ? validateFutureBookingDate(payload.bookingDate)
      : undefined;
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        gstConfig: true,
        salon: { select: { id: true, ownerId: true, parentId: true } },
      },
    });
    if (!booking) throw { status: 404, message: "Booking not found" };

    if (actor) await assertBookingAccess(id, actor, 'update');

    const locationWasRequested = payload.vendorId !== undefined
      || payload.salonId !== undefined
      || payload.branchId !== undefined;
    const nextSalonId = payload.salonId ?? booking.salonId;
    const nextBranchId = payload.branchId !== undefined
      ? payload.branchId
      : payload.salonId && payload.salonId !== booking.salonId ? null : booking.branchId;
    const location = locationWasRequested
      ? await resolveBookingLocation(nextSalonId, nextBranchId, payload.vendorId, actor)
      : null;
    const branchModuleEnabled = location?.branchModuleEnabled ?? await isBranchModuleEnabled(booking.salon.ownerId);
    if (location || payload.items !== undefined) {
      const bookingItems: Array<{ serviceId?: string | null; comboId?: string | null }> = payload.items ?? await prisma.bookingService.findMany({
        where: { bookingId: id },
        select: { serviceId: true, comboId: true, name: true, price: true, quantity: true },
      });
      await validateBookingItemLocations(location?.salonId ?? booking.salonId, location?.branchId ?? booking.branchId, bookingItems.map(({ serviceId, comboId }) => ({
        serviceId: serviceId ?? undefined,
        comboId: comboId ?? undefined,
      })), branchModuleEnabled);
    }

    const requestedTotalAmount = payload.totalAmount === undefined ? undefined : Number(payload.totalAmount);
    const items = payload.items as Array<{ serviceId?: string; comboId?: string; name: string; price: number | string; quantity?: number }> | undefined;
    if (items?.some((item) => !item.name.trim()
      || !Number.isFinite(Number(item.price))
      || Number(item.price) < 0
      || !Number.isInteger(Number(item.quantity ?? 1))
      || Number(item.quantity ?? 1) < 1)) {
      throw { status: 400, code: 'INVALID_BOOKING_ITEM', message: 'Each booking service must include a name, valid price, and positive whole-number quantity.' };
    }
    const scheduleBranchId = location ? location.branchId : booking.branchId;
    const scheduleWasChanged = Boolean(rescheduledDate || location || items || payload.staffId !== undefined);
    const targetStatus = payload.status ?? booking.status;
    const targetStaffId = payload.staffId !== undefined ? payload.staffId : booking.staffId;
    const shouldValidateStaffAvailability = isStaffAvailabilityBlockingStatus(targetStatus)
      && (scheduleWasChanged || payload.status !== undefined && payload.status !== booking.status);
    const shouldUpdateStaffServiceState = payload.status === BookingStatus.IN_PROGRESS && booking.status !== BookingStatus.IN_PROGRESS
      || booking.status === BookingStatus.IN_PROGRESS && targetStatus !== BookingStatus.IN_PROGRESS;
    let scheduleValidation: { durationMinutes: number; serviceIds: string[] } | undefined;
    if (scheduleWasChanged || shouldValidateStaffAvailability) {
      const scheduleItems = items ?? await prisma.bookingService.findMany({
        where: { bookingId: id },
        select: { serviceId: true, comboId: true, quantity: true },
      });
      const serviceIds = [...new Set(scheduleItems.map((item) => item.serviceId).filter(Boolean))] as string[];
      const comboIds = [...new Set(scheduleItems.map((item) => item.comboId).filter(Boolean))] as string[];
      const scheduleSalonId = location?.salonId ?? booking.salonId;
      const [serviceRows, comboRows, salonVenue, branchVenue] = await Promise.all([
        prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { id: true, baseDuration: true } }),
        prisma.combo.findMany({ where: { id: { in: comboIds } }, select: { id: true, duration: true, items: { select: { serviceId: true } } } }),
        prisma.salon.findUnique({ where: { id: scheduleSalonId }, select: { timings: true } }),
        scheduleBranchId
          ? prisma.salon.findUnique({ where: { id: scheduleBranchId }, select: { timings: true } })
          : Promise.resolve(null),
      ]);
      const durationByService = new Map(serviceRows.map((service) => [service.id, service.baseDuration]));
      const durationByCombo = new Map(comboRows.map((combo) => [combo.id, combo.duration]));
      const durationMinutes = Math.max(1, scheduleItems.reduce((sum, item) => {
        const duration = item.serviceId
          ? durationByService.get(item.serviceId) ?? customerDiscoveryConfig.bookingSlotIntervalMinutes
          : item.comboId
            ? durationByCombo.get(item.comboId) ?? customerDiscoveryConfig.bookingSlotIntervalMinutes
            : customerDiscoveryConfig.bookingSlotIntervalMinutes;
        return sum + duration * Number(item.quantity ?? 1);
      }, 0));
      scheduleValidation = {
        durationMinutes,
        serviceIds: [
          ...serviceIds,
          ...comboRows.flatMap((combo) => combo.items.map((item) => item.serviceId)),
        ],
      };
      assertBookingWorkingHours(
        salonVenue?.timings,
        branchVenue?.timings,
        scheduleBranchId,
        rescheduledDate ?? booking.bookingDate,
        durationMinutes,
      );
    }
    const itemsTotalAmount = items ? calculateBookingSubtotal(items) : undefined;
    const totalAmount = itemsTotalAmount ?? requestedTotalAmount;
    const discount = payload.discount === undefined ? undefined : Number(payload.discount);
    if (totalAmount !== undefined && (!Number.isFinite(totalAmount) || totalAmount < 0)) {
      throw { status: 400, code: 'INVALID_BOOKING_AMOUNT', message: 'Enter a valid non-negative booking amount.' };
    }
    if (discount !== undefined && (!Number.isFinite(discount) || discount < 0 || discount > 100)) {
      throw { status: 400, code: 'INVALID_BOOKING_DISCOUNT', message: 'Discount must be a number between 0 and 100.' };
    }
    let updateData: Record<string, any> = {};
    for (const field of ['status', 'bookingDate', 'staffId', 'notes'] as const) {
      if (payload[field] !== undefined) updateData[field] = payload[field];
    }
    if (payload.status === BookingStatus.CHECKED_IN) {
      updateData.checkedInAt = new Date();
      updateData.checkedInById = actor?.userId ?? null;
    }
    if (rescheduledDate) updateData.bookingDate = rescheduledDate;
    if (totalAmount !== undefined) updateData.totalAmount = totalAmount;
    if (discount !== undefined) updateData.discount = discount;
    if (location) {
      updateData.salonId = location.salonId;
      updateData.branchId = location.branchId;
    }

    const updatedBooking = await prisma.$transaction(async (tx) => {
      const locationChanged = Boolean(location && (location.salonId !== booking.salonId || location.branchId !== booking.branchId));
      const staffIdsToLock = new Set<string>();
      if (shouldValidateStaffAvailability && targetStaffId) staffIdsToLock.add(targetStaffId);
      if (shouldUpdateStaffServiceState && booking.staffId) staffIdsToLock.add(booking.staffId);
      for (const staffId of [...staffIdsToLock].sort()) {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SalonStaff" WHERE "id" = ${staffId} FOR UPDATE`);
      }
      if (payload.status !== undefined || shouldValidateStaffAvailability && targetStaffId) {
        await lockBooking(tx, id);
        const latestBooking = await tx.booking.findUnique({
          where: { id },
          select: { status: true, staffId: true, bookingDate: true, createdAt: true, totalPaid: true },
        });
        if (!latestBooking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
        if (payload.status !== undefined
          && !bookingStatusTransitions[latestBooking.status].includes(payload.status)) {
          throw { status: 409, code: "INVALID_BOOKING_STATUS_TRANSITION", message: `A booking cannot transition from ${latestBooking.status} to ${payload.status}.` };
        }
        if (payload.status === BookingStatus.CHECKED_IN
          && latestBooking.status === BookingStatus.CHECKED_IN) {
          throw { status: 409, code: "BOOKING_ALREADY_CHECKED_IN", message: "This booking has already been checked in." };
        }
        if (shouldValidateStaffAvailability
          && (latestBooking.status !== booking.status
            || latestBooking.staffId !== booking.staffId
            || latestBooking.bookingDate.getTime() !== booking.bookingDate.getTime())) {
          throw { status: 409, code: "BOOKING_AVAILABILITY_CHANGED", message: "Booking details changed while confirming. Refresh and try again." };
        }
        if (shouldUpdateStaffServiceState
          && (latestBooking.status !== booking.status || latestBooking.staffId !== booking.staffId)) {
          throw { status: 409, code: "BOOKING_AVAILABILITY_CHANGED", message: "Booking details changed while updating service status. Refresh and try again." };
        }
        if (targetStatus === BookingStatus.CONFIRMED
          && latestBooking.status === BookingStatus.PENDING
          && isPendingReservationExpired(latestBooking.createdAt, Number(latestBooking.totalPaid))) {
          throw {
            status: 409,
            code: "BOOKING_RESERVATION_EXPIRED",
            message: "The booking request expired before staff confirmation. Create a new booking to reserve this time.",
          };
        }
        if (targetStatus === BookingStatus.CONFIRMED
          && latestBooking.status === BookingStatus.PENDING
          && (rescheduledDate ?? latestBooking.bookingDate) <= new Date()) {
          throw { status: 409, code: "BOOKING_DATE_PASSED", message: "A past booking cannot be confirmed." };
        }
        if (targetStatus === BookingStatus.CONFIRMED
          && booking.status === BookingStatus.PENDING
          && !isWithinMaximumAdvanceBookingWindow(rescheduledDate ?? booking.bookingDate)) {
          throw {
            status: 409,
            code: "BOOKING_TOO_FAR_IN_ADVANCE",
            message: `Bookings can be confirmed up to ${customerDiscoveryConfig.maximumAdvanceBookingDays} days in advance.`,
          };
        }
        if (shouldValidateStaffAvailability && targetStaffId) {
          if (!scheduleValidation) {
            throw { status: 500, code: "BOOKING_SCHEDULE_VALIDATION_MISSING", message: "Unable to validate the booking schedule." };
          }
          const scheduleDate = rescheduledDate ?? booking.bookingDate;
          const scheduleDateOnly = getLocalDateTimeParts(scheduleDate, customerDiscoveryConfig.timeZone).date;
          const availabilityStaff = await tx.salonStaff.findUnique({
            where: { id: targetStaffId },
            select: {
              id: true,
              salonId: true,
              isActive: true,
              availabilityStatus: true,
              availabilityStatusBeforeBusy: true,
              slotBlocks: {
                where: { date: new Date(`${scheduleDateOnly}T00:00:00.000Z`) },
                select: { startTime: true, endTime: true },
              },
              attendances: {
                where: { date: new Date(`${scheduleDateOnly}T00:00:00.000Z`) },
                select: { status: true, checkOutTime: true },
              },
              staffProfile: {
                select: {
                  employmentStatus: true,
                  serviceAssignments: { select: { serviceId: true } },
                  workingSchedule: {
                    select: {
                      workingDays: true,
                      weeklyOffDays: true,
                      shiftStartTime: true,
                      shiftEndTime: true,
                      breakStartTime: true,
                      breakEndTime: true,
                      appointmentAvailability: true,
                      isActive: true,
                      maximumDailyBookings: true,
                    },
                  },
                },
              },
            },
          });
          const rootSalonId = location?.salonId ?? booking.salonId;
          const targetBranchId = location ? location.branchId : booking.branchId;
          const branchSalonIds = branchModuleEnabled
            ? targetBranchId ? [targetBranchId] : []
            : (await tx.salon.findMany({ where: { parentId: rootSalonId }, select: { id: true } })).map(({ id: branchId }) => branchId);
          if (!availabilityStaff?.isActive
            || ![rootSalonId, ...branchSalonIds].includes(availabilityStaff.salonId)) {
            throw { status: 400, code: "INVALID_BOOKING_STAFF_SCOPE", message: "The selected staff member is not active at this salon or branch." };
          }
          if ((availabilityStaff.staffProfile && availabilityStaff.staffProfile.employmentStatus !== "ACTIVE")
            || !await staffHasAvailability(
              tx,
              availabilityStaff,
              scheduleDate,
              scheduleValidation.durationMinutes,
              scheduleValidation.serviceIds,
              undefined,
              id,
            )) {
            throw { status: 409, code: "BOOKING_SLOT_UNAVAILABLE", message: "The selected staff member or appointment time is no longer available." };
          }
        }
      }
      if (locationChanged) {
        const [payments, finance] = await Promise.all([
          tx.payment.count({ where: { bookingId: id } }),
          tx.bookingFinancialTransaction.findUnique({ where: { bookingId: id }, select: { id: true } }),
        ]);
        if (payments > 0 || finance) {
          throw { status: 409, code: 'BOOKING_UPDATE_NOT_ALLOWED', message: 'A booking with payment or financial records cannot be moved to another location.' };
        }
      }
      if (totalAmount !== undefined || discount !== undefined || locationChanged && location?.salonId !== booking.salonId) {
        const calculatedAmount = totalAmount ?? booking.totalAmount;
        const discountPercent = discount ?? booking.discount;
        const discountAmount = roundCurrency(calculatedAmount * discountPercent / 100);
        const finalAmount = roundCurrency(calculatedAmount - discountAmount);
        updateData = {
          ...updateData,
          totalAmount: calculatedAmount,
          discount: discountPercent,
          discountAmount,
          taxableAmount: finalAmount,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTaxAmount: 0,
          finalAmount,
          gstConfigurationId: null,
        };
        if (finalAmount < Number(booking.totalPaid)) {
          throw { status: 409, code: 'BOOKING_AMOUNT_BELOW_PAID', message: 'The updated booking total cannot be less than the amount already paid.' };
        }
      }
      if (payload.staffId !== undefined || location) {
        const staffId = payload.staffId !== undefined ? payload.staffId : booking.staffId;
        const rootSalonId = location?.salonId ?? booking.salonId;
        const branchSalonIds = branchModuleEnabled
          ? location?.branchId ?? booking.branchId ? [location?.branchId ?? booking.branchId!] : []
          : (await tx.salon.findMany({ where: { parentId: rootSalonId }, select: { id: true } })).map(({ id }) => id);
        const allowedSalonIds = [rootSalonId, ...branchSalonIds];
        if (staffId) {
          const staff = await tx.salonStaff.findUnique({ where: { id: staffId }, select: { salonId: true, isActive: true } });
          if (!staff || !staff.isActive || !allowedSalonIds.includes(staff.salonId)) {
            throw { status: 400, code: 'INVALID_BOOKING_STAFF_SCOPE', message: 'The selected Staff member is not active at this Salon or Branch.' };
          }
        }
      }
      if (items) {
        if (booking.status === BookingStatus.DONE) {
          await syncBookingInventoryConsumption(tx, id, false, actor?.userId, { discardDraft: true });
        }
        await tx.bookingService.deleteMany({ where: { bookingId: id } });
        await tx.bookingService.createMany({
          data: items.map((item) => ({
            bookingId: id,
            serviceId: item.serviceId ?? null,
            comboId: item.comboId ?? null,
            name: item.name.trim(),
            price: Number(item.price),
            quantity: Number(item.quantity ?? 1),
          })),
        });
      }
      if (payload.status === BookingStatus.DONE) {
        await tx.bookingService.updateMany({
          where: { bookingId: id, status: { not: "CANCELLED" }, completedAt: null },
          data: { status: "COMPLETED", completedAt: new Date() },
        });
        await tx.couponRedemption.updateMany({
          where: { bookingId: id, status: "APPLIED" },
          data: { status: "REDEEMED", redeemedAt: new Date() },
        });
      }
      const updated = await tx.booking.update({
        where: { id },
        data: updateData,
        include: {
          services: {
            include: {
              service: { select: { baseDuration: true } },
              combo: { select: { duration: true } },
            },
          },
          payments: true,
          gstConfig: true,
          salon: { select: { id: true, name: true, owner: { select: { id: true, firstName: true, lastName: true } } } },
          branch: { select: { id: true, name: true, parentId: true } },
        },
      });
      if (payload.status === BookingStatus.CANCELLED || payload.status === BookingStatus.NO_SHOW) await cancelBookingFinance(id, tx);
      if (payload.status === BookingStatus.DONE) {
        await recordEligibleBookingFinance(tx, id);
        const payments = await tx.payment.aggregate({
          where: { bookingId: id, status: PaymentStatus.COMPLETED },
          _sum: { amount: true },
        });
        const paidAmount = Number(payments._sum.amount ?? 0);
        if (paidAmount >= Number(updated.finalAmount)) {
          await processReferralRewardsForCustomer(tx, updated.customerId, "BOOKING_COMPLETED_PAID", Number(updated.finalAmount), paidAmount);
        }
      }
      if (updated.status !== BookingStatus.CHECKED_IN && updated.status !== BookingStatus.IN_PROGRESS
        && (payload.status !== undefined || items !== undefined)) {
        await syncBookingInventoryConsumption(
          tx,
          id,
          updated.status === BookingStatus.DONE,
          actor?.userId,
          { discardDraft: updated.status === BookingStatus.CANCELLED || updated.status === BookingStatus.NO_SHOW },
        );
      }
      if (shouldUpdateStaffServiceState) {
        if (updated.status === BookingStatus.IN_PROGRESS && updated.staffId) {
          await markStaffBusyForService(tx, updated.staffId, actor?.userId, new Date());
        } else if (booking.status === BookingStatus.IN_PROGRESS && booking.staffId) {
          await restoreStaffAvailabilityAfterService(tx, booking.staffId, id, actor?.userId, new Date());
        }
      }
      return { ...updated, ...getBookingAppointmentTimeFields(updated) };
    });
    const availabilityStaffId = shouldUpdateStaffServiceState
      ? updatedBooking.staffId ?? booking.staffId
      : booking.staffId;
    if ((scheduleWasChanged || shouldUpdateStaffServiceState) && availabilityStaffId) {
      publishSlotAvailabilityUpdated({
        salonId: booking.salonId,
        branchId: booking.branchId,
        staffId: availabilityStaffId,
        date: getLocalDateTimeParts(booking.bookingDate, customerDiscoveryConfig.timeZone).date,
        status: "UPDATED",
      });
    }
    await publishBookingSlotChange(id);
    return updatedBooking;
  },

  async startStaffService(bookingId: string, actor: BookingActor) {
    const assignedBooking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, staffId: true } });
    if (!assignedBooking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    const staff = assignedBooking.staffId ? await prisma.salonStaff.findFirst({
      where: { id: assignedBooking.staffId, userId: actor.userId, isActive: true },
      select: { id: true, salonId: true, availabilityStatus: true, availabilityStatusBeforeBusy: true },
      orderBy: { createdAt: "asc" },
    }) : null;
    if (!staff) throw { status: 403, code: "BOOKING_STAFF_ASSIGNMENT_REQUIRED", message: "Only the assigned staff member can start this service." };
    const now = new Date();
    const localDate = getLocalDateTimeParts(now, customerDiscoveryConfig.timeZone).date;
    const date = new Date(`${localDate}T00:00:00.000Z`);
    const updatedBooking = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SalonStaff" WHERE "id" = ${staff.id} FOR UPDATE`);
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        select: { id: true, salonId: true, branchId: true, staffId: true, status: true },
      });
      if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      if (booking.staffId !== staff.id || (booking.branchId && booking.branchId !== staff.salonId)
        || (!booking.branchId && booking.salonId !== staff.salonId)) {
        throw { status: 403, code: "BOOKING_STAFF_ASSIGNMENT_REQUIRED", message: "You can only start a service assigned to your staff membership and branch." };
      }
      if (booking.status !== BookingStatus.CONFIRMED && booking.status !== BookingStatus.CHECKED_IN) {
        throw { status: 409, code: "BOOKING_NOT_STARTABLE", message: "Only confirmed or checked-in bookings can be started." };
      }
      const [attendance, activeService] = await Promise.all([
        tx.attendance.findUnique({
          where: { staffId_date: { staffId: staff.id, date } },
          select: { checkInTime: true, checkOutTime: true, status: true },
        }),
        tx.booking.findFirst({
          where: {
            staffId: staff.id,
            status: { in: [BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS] },
            id: { not: bookingId },
          },
          select: { id: true },
        }),
      ]);
      if (!attendance?.checkInTime || attendance.checkOutTime || attendance.status === "ABSENT") {
        throw { status: 409, code: "STAFF_NOT_CHECKED_IN", message: "Check in before starting a service." };
      }
      if (activeService) {
        throw { status: 409, code: "SERVICE_ALREADY_IN_PROGRESS", message: "Complete the current service before starting another." };
      }
      const updated = await tx.booking.update({
        where: { id: bookingId },
        data: {
          status: BookingStatus.IN_PROGRESS,
          ...(booking.status === BookingStatus.CONFIRMED
            ? { checkedInAt: now, checkedInById: actor.userId }
            : {}),
        },
        include: { services: true, customer: { select: { firstName: true, lastName: true } } },
      });
      await tx.bookingService.updateMany({
        where: { bookingId, status: { not: "CANCELLED" } },
        data: { status: "PENDING", completedAt: null },
      });
      await markStaffBusyForService(tx, staff.id, actor.userId, now);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await publishBookingSlotChange(bookingId);
    return updatedBooking;
  },

  async completeStaffService(bookingId: string, actor: BookingActor, notes?: string) {
    const assignedBooking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, staffId: true } });
    if (!assignedBooking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    const staff = assignedBooking.staffId ? await prisma.salonStaff.findFirst({
      where: { id: assignedBooking.staffId, userId: actor.userId, isActive: true },
      select: { id: true, salonId: true },
      orderBy: { createdAt: "asc" },
    }) : null;
    if (!staff) throw { status: 403, code: "BOOKING_STAFF_ASSIGNMENT_REQUIRED", message: "Only the assigned staff member can complete this service." };
    const now = new Date();
    const updatedBooking = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SalonStaff" WHERE "id" = ${staff.id} FOR UPDATE`);
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        select: {
          id: true,
          salonId: true,
          branchId: true,
          staffId: true,
          status: true,
          notes: true,
        },
      });
      if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      if (booking.staffId !== staff.id || (booking.branchId && booking.branchId !== staff.salonId)
        || (!booking.branchId && booking.salonId !== staff.salonId)) {
        throw { status: 403, code: "BOOKING_STAFF_ASSIGNMENT_REQUIRED", message: "You can only complete a service assigned to your staff membership and branch." };
      }
      if (booking.status !== BookingStatus.IN_PROGRESS && booking.status !== BookingStatus.CHECKED_IN) {
        throw { status: 409, code: "SERVICE_NOT_IN_PROGRESS", message: "Only an in-service booking can be completed." };
      }
      const completionNote = notes?.trim() ? `Service completion notes: ${notes.trim()}` : undefined;
      const savedNotes = completionNote
        ? [booking.notes?.trim(), completionNote].filter(Boolean).join("\n")
        : booking.notes;
      await tx.bookingService.updateMany({
        where: { bookingId, status: { not: "CANCELLED" } },
        data: { status: "COMPLETED", completedAt: now },
      });
      const updated = await tx.booking.update({
        where: { id: bookingId },
        data: { status: BookingStatus.DONE, ...(completionNote ? { notes: savedNotes } : {}) },
        include: { services: true, customer: { select: { firstName: true, lastName: true } } },
      });
      await tx.couponRedemption.updateMany({
        where: { bookingId, status: "APPLIED" },
        data: { status: "REDEEMED", redeemedAt: now },
      });
      await syncBookingInventoryConsumption(tx, bookingId, true, actor.userId, { discardDraft: true });
      await recordEligibleBookingFinance(tx, bookingId);
      const payments = await tx.payment.aggregate({
        where: { bookingId, status: PaymentStatus.COMPLETED },
        _sum: { amount: true },
      });
      const paidAmount = Number(payments._sum.amount ?? 0);
      if (paidAmount >= Number(updated.finalAmount)) {
        await processReferralRewardsForCustomer(tx, updated.customerId, "BOOKING_COMPLETED_PAID", Number(updated.finalAmount), paidAmount);
      }
      await restoreStaffAvailabilityAfterService(tx, staff.id, bookingId, actor.userId, now);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await publishBookingSlotChange(bookingId);
    return updatedBooking;
  },

  async updateBookingServiceStatus(bookingId: string, bookingServiceId: string, status: "PENDING" | "COMPLETED" | "CANCELLED", actor?: BookingActor) {
    if (actor) await assertBookingAccess(bookingId, actor, "update");
    return prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        select: { id: true, status: true, billingInvoice: { select: { status: true } } },
      });
      if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      const item = await tx.bookingService.findFirst({
        where: { id: bookingServiceId, bookingId },
        select: { id: true, status: true },
      });
      if (!item) throw { status: 404, code: "BOOKING_SERVICE_NOT_FOUND", message: "Booking service not found." };
      if (item.status === "PENDING" && status === "COMPLETED" && booking.billingInvoice?.status !== "ISSUED") {
        throw { status: 409, code: "INVOICE_NOT_FINALIZED", message: "Issue the invoice before completing an additional service." };
      }
      if (booking.status === "CANCELLED" || booking.status === "NO_SHOW") {
        throw { status: 409, code: "BOOKING_NOT_ACTIVE", message: "Services cannot be changed on a cancelled or missed booking." };
      }
      await tx.bookingService.update({
        where: { id: item.id },
        data: { status, completedAt: status === "COMPLETED" ? new Date() : null },
      });
      await syncBookingInventoryConsumption(
        tx,
        bookingId,
        true,
        actor?.userId,
      );
      return tx.bookingService.findUnique({ where: { id: item.id } });
    });
  },

  async addPayment(bookingId: string, payload: any, actor?: BookingActor) {
    if (actor) await assertBookingAccess(bookingId, actor, 'add a payment to');
    const amount = Number(payload.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw { status: 400, message: "Payment amount must be a valid positive number" };
    if (Math.abs(roundCurrency(amount) - amount) > 0.000001) {
      throw { status: 400, code: 'INVALID_PAYMENT_AMOUNT', message: 'Payment amount must have at most two decimal places.' };
    }
    if (payload.method === PaymentMethod.WALLET) {
      throw { status: 400, code: 'WALLET_PAYMENT_FLOW_REQUIRED', message: 'Wallet payments must use the authenticated customer booking payment endpoint.' };
    }
    if (payload.method === PaymentMethod.RAZORPAY) {
      return prisma.$transaction(async (tx) => {
        await lockBooking(tx, bookingId);
        const booking = await tx.booking.findUnique({
          where: { id: bookingId },
          select: { id: true, salonId: true, status: true, finalAmount: true, totalPaid: true },
        });
        if (!booking) throw { status: 404, message: "Booking not found" };
        if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW) {
          throw { status: 409, code: 'BOOKING_NOT_PAYABLE', message: 'Cancelled bookings cannot accept payments.' };
        }
        const balance = roundCurrency(Number(booking.finalAmount) - Number(booking.totalPaid));
        if (balance <= 0) throw { status: 409, code: 'BOOKING_ALREADY_PAID', message: 'Booking is already fully paid.' };
        if (amount > balance) throw { status: 400, message: "Payment exceeds the booking balance" };
        return createOrReuseRazorpayOrder(tx, booking, amount);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    }
    return prisma.$transaction(async (tx) => {
      await lockBooking(tx, bookingId);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        select: { id: true, customerId: true, status: true, finalAmount: true, totalPaid: true },
      });
      if (!booking) throw { status: 404, message: "Booking not found" };
      if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW) {
        throw { status: 409, code: 'BOOKING_NOT_PAYABLE', message: 'Cancelled bookings cannot accept payments.' };
      }
      const balance = roundCurrency(Number(booking.finalAmount) - Number(booking.totalPaid));
      if (balance <= 0) throw { status: 409, code: 'BOOKING_ALREADY_PAID', message: 'Booking is already fully paid.' };
      if (amount > balance) throw { status: 400, message: "Payment exceeds the booking balance" };
      const payment = await tx.payment.create({
        data: {
          bookingId,
          amount,
          method: payload.method as PaymentMethod,
          paymentMode: BillingPaymentMode.MANUAL,
          status: PaymentStatus.COMPLETED,
          completedAt: new Date(),
          transactionId: payload.transactionId,
          confirmedById: actor?.userId,
        },
      });

      await tx.booking.update({
        where: { id: bookingId },
        data: {
          totalPaid: { increment: amount }
        }
      });

      if (booking.status === BookingStatus.DONE && Number(booking.totalPaid) + amount >= Number(booking.finalAmount)) {
        await processReferralRewardsForCustomer(
          tx,
          booking.customerId,
          "BOOKING_COMPLETED_PAID",
          Number(booking.finalAmount),
          Number(booking.totalPaid) + amount,
        );
      }
      await recordEligibleBookingFinance(tx, bookingId);
      return payment;
    });
  },

  async initiateCustomerBookingPayment(
    bookingId: string,
    customerId: string,
    useWallet: boolean,
    redemption?: { requestedAmount?: number; walletOnly?: boolean },
  ) {
    return prisma.$transaction(async (tx) => {
      await lockBooking(tx, bookingId);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        select: {
          id: true,
          customerId: true,
          salonId: true,
          status: true,
          totalAmount: true,
          discountAmount: true,
          totalTaxAmount: true,
          finalAmount: true,
          totalPaid: true,
          coupon: { select: { paymentMethods: true } },
        },
      });
      if (!booking || booking.customerId !== customerId) {
        throw { status: 404, code: 'BOOKING_NOT_FOUND', message: 'Booking not found.' };
      }
      if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW) {
        throw { status: 409, code: 'BOOKING_NOT_PAYABLE', message: 'Cancelled bookings cannot accept payments.' };
      }

      const finalAmount = roundCurrency(Number(booking.finalAmount));
      let totalPaid = roundCurrency(Number(booking.totalPaid));
      let balance = roundCurrency(finalAmount - totalPaid);
      const walletIdempotencyKey = `booking-wallet:${booking.id}`;
      const priorWalletPayment = await tx.payment.findUnique({ where: { idempotencyKey: walletIdempotencyKey } });
      if (balance <= 0 && !(useWallet && redemption?.walletOnly && priorWalletPayment)) {
        throw { status: 409, code: 'BOOKING_ALREADY_PAID', message: 'Booking is already fully paid.' };
      }
      let walletDeducted = useWallet && priorWalletPayment ? Number(priorWalletPayment.amount ?? 0) : 0;
      let walletPayment = priorWalletPayment;
      if (useWallet && !priorWalletPayment) {
        const settings = await getWalletRedemptionSettings(tx);
        if (!settings.walletRedemptionEnabled) {
          throw { status: 409, code: 'WALLET_REDEMPTION_DISABLED', message: 'Wallet redemption is currently disabled.', messageKey: 'wallet.redemption_disabled' };
        }
        if (!settings.eligibleTransactionTypes.includes('BOOKING')) {
          throw { status: 409, code: 'WALLET_ORDER_NOT_ELIGIBLE', message: 'This booking is not eligible for wallet redemption.', messageKey: 'wallet.order_not_eligible' };
        }
        let eligibleAmount = 0;
        let candidateAmount = 0;
        let wallet: { id: string; balance: number } | null = null;
        if (finalAmount >= Number(settings.minimumOrderAmount)) {
          const periods = getIndiaRedemptionPeriods();
          const [dailyTotal, monthlyTotal] = await Promise.all([
            tx.walletTransaction.aggregate({
              where: {
                customerId,
                type: 'DEBIT',
                status: 'COMPLETED',
                referenceType: 'BOOKING_PAYMENT',
                createdAt: periods.day,
              },
              _sum: { amount: true },
            }),
            tx.walletTransaction.aggregate({
              where: {
                customerId,
                type: 'DEBIT',
                status: 'COMPLETED',
                referenceType: 'BOOKING_PAYMENT',
                createdAt: periods.month,
              },
              _sum: { amount: true },
            }),
          ]);
          await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "CustomerWallet" WHERE "customerId" = ${customerId} FOR UPDATE`);
          wallet = await tx.customerWallet.findUnique({
            where: { customerId },
            select: { id: true, balance: true },
          });
          candidateAmount = calculateRedeemableAmount({
            availableBalance: roundCurrency(Number(wallet?.balance ?? 0)),
            bookingBalance: balance,
            eligibleOrderAmount: finalAmount,
            requestedAmount: redemption?.requestedAmount,
            maximumPerTransaction: Number(settings.maximumRedemptionPerTransaction),
            remainingDailyLimit: Math.max(0, Number(settings.maximumDailyRedemption) - Number(dailyTotal._sum.amount ?? 0)),
            remainingMonthlyLimit: Math.max(0, Number(settings.maximumMonthlyRedemption) - Number(monthlyTotal._sum.amount ?? 0)),
            maximumWalletUsagePercentage: Number(settings.maximumWalletUsagePercentage),
          });
          eligibleAmount = candidateAmount >= Number(settings.minimumRedemptionAmount) ? candidateAmount : 0;
        }
        if (redemption?.walletOnly && eligibleAmount <= 0) {
          const balanceAvailable = Number(wallet?.balance ?? 0) > 0;
          const messageKey = finalAmount < Number(settings.minimumOrderAmount)
            ? 'wallet.order_not_eligible'
            : !balanceAvailable
              ? 'wallet.insufficient_balance'
              : candidateAmount > 0
                ? 'wallet.redemption_below_minimum'
                : 'wallet.redemption_limit_exceeded';
          const code = messageKey === 'wallet.insufficient_balance'
            ? 'INSUFFICIENT_WALLET_BALANCE'
            : messageKey === 'wallet.order_not_eligible'
              ? 'WALLET_ORDER_NOT_ELIGIBLE'
              : messageKey === 'wallet.redemption_below_minimum'
                ? 'WALLET_REDEMPTION_BELOW_MINIMUM'
                : 'WALLET_REDEMPTION_LIMIT_EXCEEDED';
          throw { status: 409, code, message: 'The requested wallet redemption is not permitted.', messageKey };
        }
        if (wallet && eligibleAmount > 0) {
          const previousCents = Math.round(Number(wallet.balance ?? 0) * 100);
          const amountCents = Math.round(eligibleAmount * 100);
          const previousBalance = previousCents / 100;
          const updatedBalance = (previousCents - amountCents) / 100;
          const debit = await tx.customerWallet.updateMany({
            where: { id: wallet.id, balance: { gte: eligibleAmount } },
            data: { balance: updatedBalance },
          });
          if (debit.count !== 1) {
            throw { status: 409, code: 'INSUFFICIENT_WALLET_BALANCE', message: 'Wallet balance changed while processing this payment. Please retry.' };
          }
          const transaction = await tx.walletTransaction.create({
            data: {
              walletId: wallet.id,
              customerId,
              type: 'DEBIT',
              amount: eligibleAmount,
              previousBalance,
              updatedBalance,
              paymentMethod: 'WALLET',
              referenceType: 'BOOKING_PAYMENT',
              referenceId: booking.id,
              description: 'Booking payment',
              status: 'COMPLETED',
            },
          });
          walletPayment = await tx.payment.create({
            data: {
              bookingId: booking.id,
              amount: eligibleAmount,
              method: PaymentMethod.WALLET,
              paymentMode: BillingPaymentMode.MANUAL,
              status: PaymentStatus.COMPLETED,
              completedAt: new Date(),
              transactionId: transaction.id,
              idempotencyKey: walletIdempotencyKey,
            },
          });
          walletDeducted = eligibleAmount;
          totalPaid = roundCurrency(totalPaid + eligibleAmount);
          await tx.booking.update({ where: { id: booking.id }, data: { totalPaid } });
          if (booking.status === BookingStatus.DONE && totalPaid >= finalAmount) {
            await processReferralRewardsForCustomer(tx, customerId, "BOOKING_COMPLETED_PAID", finalAmount, totalPaid);
          }
          await recordEligibleBookingFinance(tx, booking.id);
        }
        if (redemption?.walletOnly && walletDeducted <= 0) {
          throw { status: 409, code: 'INSUFFICIENT_WALLET_BALANCE', message: 'The available wallet balance is insufficient.', messageKey: 'wallet.insufficient_balance' };
        }
      }

      balance = Math.max(0, roundCurrency(finalAmount - totalPaid));
      const allowedCouponPaymentMethods = booking.coupon?.paymentMethods ?? [];
      if (allowedCouponPaymentMethods.length
        && ((walletDeducted > 0 && !allowedCouponPaymentMethods.includes(PaymentMethod.WALLET))
          || (balance > 0 && !allowedCouponPaymentMethods.includes(PaymentMethod.RAZORPAY)))) {
        throw { status: 409, code: "COUPON_PAYMENT_METHOD_INELIGIBLE", message: "The selected payment method is not eligible for this coupon." };
      }
      const razorpay = balance > 0 && !redemption?.walletOnly
        ? await createOrReuseRazorpayOrder(tx, booking, balance)
        : undefined;
      const completedPayments = await tx.payment.findMany({
        where: { bookingId: booking.id, status: PaymentStatus.COMPLETED },
        select: {
          id: true,
          amount: true,
          method: true,
          refunds: { where: { status: 'PROCESSED' }, select: { amount: true } },
        },
      });
      const walletPaymentIds = completedPayments
        .filter((payment) => payment.method === PaymentMethod.WALLET)
        .map((payment) => payment.id);
      const walletRefunds = walletPaymentIds.length
        ? await tx.walletTransaction.findMany({
          where: {
            referenceType: 'BOOKING_REFUND',
            referenceId: { in: walletPaymentIds },
            type: 'REFUND',
            status: 'COMPLETED',
          },
          select: { referenceId: true, amount: true },
        })
        : [];
      const walletRefundByPayment = new Map<string, number>();
      for (const refund of walletRefunds) {
        if (refund.referenceId) {
          walletRefundByPayment.set(
            refund.referenceId,
            (walletRefundByPayment.get(refund.referenceId) ?? 0) + Number(refund.amount),
          );
        }
      }
      const walletPaid = roundCurrency(completedPayments
        .filter((payment) => payment.method === PaymentMethod.WALLET)
        .reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) - (walletRefundByPayment.get(payment.id) ?? 0)), 0));
      const razorpayPaid = roundCurrency(completedPayments
        .filter((payment) => payment.method === PaymentMethod.RAZORPAY)
        .reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) - payment.refunds.reduce((refunded, refund) => refunded + Number(refund.amount), 0)), 0));
      const currentWallet = await tx.customerWallet.findUnique({ where: { customerId }, select: { balance: true, currency: true } });

      return {
        bookingId: booking.id,
        subtotal: booking.totalAmount,
        discount: booking.discountAmount,
        gstAmount: booking.totalTaxAmount,
        finalAmount,
        totalPaid,
        walletPaid,
        razorpayPaid,
        walletDeducted,
        walletBalance: Number(currentWallet?.balance ?? 0),
        currency: currentWallet?.currency ?? 'INR',
        remainingAmount: balance,
        paymentStatus: paymentStatusFor(totalPaid, finalAmount),
        walletPayment,
        razorpayPayment: razorpay?.payment,
        checkout: razorpay?.checkout,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },

  async verifyRazorpayPayment(bookingId: string, payload: any, actor?: BookingActor) {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: { id: true, customerId: true, status: true },
    });
    if (!booking || (actor?.roles.includes('CUSTOMER') && booking.customerId !== actor.userId)) {
      throw { status: 404, code: 'BOOKING_NOT_FOUND', message: 'Booking not found.' };
    }
    if (actor && !actor.roles.includes('CUSTOMER')) await assertBookingAccess(bookingId, actor, 'verify payment for');
    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW) {
      throw { status: 409, code: 'BOOKING_NOT_PAYABLE', message: 'Cancelled bookings cannot accept payments.' };
    }
    const payment = await prisma.payment.findFirst({
      where: {
        bookingId,
        method: PaymentMethod.RAZORPAY,
        OR: [
          { gatewayOrderId: payload.razorpayOrderId },
          { gatewayPaymentId: payload.razorpayPaymentId },
          { transactionId: { in: [payload.razorpayOrderId, payload.razorpayPaymentId] } },
        ],
      },
      select: { id: true },
    });
    if (!payment) throw { status: 404, message: "Booking payment transaction not found" };
    return paymentService.verifyCheckout({
      paymentId: payment.id,
      razorpayOrderId: payload.razorpayOrderId,
      razorpayPaymentId: payload.razorpayPaymentId,
      razorpaySignature: payload.razorpaySignature,
    });
  },

  async cancelBooking(id: string, actorOrReason?: BookingActor | string, suppliedReason?: string) {
    const actor = typeof actorOrReason === "string" ? undefined : actorOrReason;
    const reason = typeof actorOrReason === "string" ? actorOrReason : suppliedReason;
    if (reason !== undefined && (reason.trim().length === 0 || reason.trim().length > 500)) {
      throw { status: 400, code: "INVALID_CANCELLATION_REASON", message: "Cancellation reason must contain 1 to 500 characters." };
    }
    if (actor) await assertBookingAccess(id, actor, 'cancel');
    const booking = await prisma.$transaction(
      (tx) => cancelBookingInTransaction(tx, id, reason, actor?.userId),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    const refunds = await refundBookingPayments(booking, actor?.userId ?? booking.customerId);
    const updatedBooking = await prisma.booking.findUnique({ where: { id } });
    if (!updatedBooking) {
      throw { status: 500, code: 'CANCELLED_BOOKING_RELOAD_FAILED', message: 'Booking was cancelled but its latest payment state could not be loaded.' };
    }
    await publishBookingSlotChange(id);
    const refundStatus = refunds.length === 0
      ? 'NONE'
      : refunds.every((refund) => refund.status === 'PROCESSED')
        ? 'PROCESSED'
        : refunds.some((refund) => refund.status === 'FAILED') ? 'FAILED' : 'PENDING';
    return {
      ...updatedBooking,
      cancellationReason: cancellationReasonFromNotes(updatedBooking.notes),
      refunds,
      refundStatus,
      refundExpectedBusinessDays: refunds.some((refund) => refund.method === PaymentMethod.RAZORPAY) ? '5-7' : undefined,
    };
  },

  async cancelExpiredPendingBookings(now = new Date(), batchSize = 50) {
    const reservationExpiryMs = customerDiscoveryConfig.reservationExpiryMinutes * 60_000;
    const cutoff = new Date(now.getTime() - reservationExpiryMs);
    const candidates = await prisma.booking.findMany({
      where: {
        status: BookingStatus.PENDING,
        totalPaid: 0,
        createdAt: { lt: cutoff },
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: batchSize,
    });
    let cancelled = 0;
    for (const candidate of candidates) {
      try {
        const booking = await prisma.$transaction(async (tx) => {
          const locks = await tx.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${candidate.id} FOR UPDATE SKIP LOCKED`,
          );
          if (!locks.length) return null;
          const current = await tx.booking.findUnique({
            where: { id: candidate.id },
            select: { id: true, status: true, totalPaid: true, createdAt: true },
          });
          if (!current
            || current.status !== BookingStatus.PENDING
            || Number(current.totalPaid) !== 0
            || current.createdAt >= cutoff) return null;
          const completedPayments = await tx.payment.count({
            where: { bookingId: current.id, status: PaymentStatus.COMPLETED },
          });
          if (completedPayments > 0) return null;
          return cancelBookingInTransaction(
            tx,
            current.id,
            `Staff confirmation was not received within ${customerDiscoveryConfig.reservationExpiryMinutes} minutes`,
          );
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        if (booking) {
          cancelled += 1;
          await publishBookingSlotChange(candidate.id);
        }
      } catch (error) {
        console.error("booking_pending_reservation_expiry_error", {
          bookingId: candidate.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return { cancelled, examined: candidates.length };
  },

  async cancelExpiredUnpaidOnlineBookings(now = new Date(), batchSize = 50) {
    const cutoff = new Date(now.getTime() - ONLINE_PAYMENT_EXPIRY_MS);
    const candidates = await prisma.payment.findMany({
      where: {
        method: PaymentMethod.RAZORPAY,
        status: PaymentStatus.PENDING,
        createdAt: { lt: cutoff },
        booking: {
          is: {
            totalPaid: 0,
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
        },
      },
      select: { bookingId: true, createdAt: true },
      distinct: ['bookingId'],
      orderBy: { createdAt: 'asc' },
      take: batchSize,
    });
    let cancelled = 0;
    for (const candidate of candidates) {
      if (!candidate.bookingId) continue;
      try {
        const booking = await prisma.$transaction(async (tx) => {
          const locks = await tx.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${candidate.bookingId!} FOR UPDATE SKIP LOCKED`,
          );
          if (!locks.length) return null;
          const current = await tx.booking.findUnique({
            where: { id: candidate.bookingId! },
            select: { id: true, customerId: true, status: true, totalPaid: true },
          });
          if (!current
            || current.status === BookingStatus.CANCELLED
            || current.status === BookingStatus.NO_SHOW
            || Number(current.totalPaid) !== 0) return null;
          const completedPayments = await tx.payment.count({
            where: { bookingId: current.id, status: PaymentStatus.COMPLETED },
          });
          if (completedPayments > 0) return null;
          const otherPendingPayments = await tx.payment.count({
            where: {
              bookingId: current.id,
              status: PaymentStatus.PENDING,
              method: { not: PaymentMethod.RAZORPAY },
            },
          });
          if (otherPendingPayments > 0) return null;
          const pendingPayment = await tx.payment.findFirst({
            where: {
              bookingId: current.id,
              method: PaymentMethod.RAZORPAY,
              status: PaymentStatus.PENDING,
              createdAt: { lt: cutoff },
            },
            select: { id: true },
          });
          if (!pendingPayment) return null;
          await tx.payment.updateMany({
            where: {
              bookingId: current.id,
              method: PaymentMethod.RAZORPAY,
              status: PaymentStatus.PENDING,
              createdAt: { lt: cutoff },
            },
            data: {
              status: PaymentStatus.FAILED,
              failureReason: 'Online payment not completed within 15 minutes',
            },
          });
          const unexpiredPaymentCount = await tx.payment.count({
            where: {
              bookingId: current.id,
              method: PaymentMethod.RAZORPAY,
              status: PaymentStatus.PENDING,
              createdAt: { gte: cutoff },
            },
          });
          if (unexpiredPaymentCount > 0) return null;
          return cancelBookingInTransaction(
            tx,
            current.id,
            'Online payment not completed within 15 minutes',
          );
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        if (booking) {
          cancelled += 1;
          await publishBookingSlotChange(booking.id);
        }
      } catch (error) {
        console.error('booking_unpaid_online_settlement_error', {
          bookingId: candidate.bookingId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return { cancelled, examined: candidates.length };
  },

  completeRazorpayOrder,
};
