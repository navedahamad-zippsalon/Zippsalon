import crypto from "crypto";
import { BillingPaymentMode, BookingMedium, BookingStatus, PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { acquireLock, releaseLock } from "../../infrastructure/redis/cache";
import { createClient as createRazorpayClient } from "../payment-gateway/razorpay.service";
import { hasFeature, subscriptionMenuIds } from "../subscription/subscription.service";
import { isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import { publicConfiguration } from "../payment-gateway/razorpay.service";
import { decrypt } from "../whatsapp/utils/encryption";
import { MetaWhatsAppProvider } from "../whatsapp/providers/meta-whatsapp.provider";
import { findSalonCustomerByMobile, resolveSalonCustomer } from "../customer/customer.service";
import { validateCoupon } from "../customer/customer-commerce.service";
import { getBookingAppointmentTimeFields } from "../booking/booking-time";
import { customerDiscoveryConfig, isWithinMaximumAdvanceBookingWindow } from "../../config/customer-discovery";
import { publishBookingSlotChange } from "../../infrastructure/realtime/booking-slot-events";
import {
  getLocalDateBounds,
  getLocalDateTimeParts,
  getLocalWeekday,
  getApplicableWorkingHoursForDay,
  getWorkingHoursViolation,
  localDateTimeToUtc,
  normalizeWorkingTime,
} from "../salon/branch-working-hours";
import {
  findAvailablePublicStaff,
  generateWorkingTimeSlots,
  getPublicStaffSlotStatus,
  isPendingReservationExpired,
} from "./public-booking-scheduling";

type Actor = { userId: string; roles: string[] };

const fail = (status: number, code: string, message: string): never => {
  throw { status, code, message };
};

const normalizeMobile = (mobile: string) => mobile.replace(/[\s()-]/g, "").replace(/^\+/, "");

const generateSlug = (name: string) => {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 55) || "salon";
  return `${base}-${crypto.randomBytes(4).toString("hex")}`;
};

const dobFromAge = (age?: number) => age ? new Date(`${new Date().getUTCFullYear() - age}-01-01T00:00:00.000Z`) : undefined;
const fullName = (user: { firstName: string; lastName: string | null }) => `${user.firstName} ${user.lastName ?? ""}`.trim();

async function assertVendorSalon(actor: Actor, salonId: string) {
  const admin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
  const salon = await prisma.salon.findUnique({ where: { id: salonId }, select: { id: true, name: true, parentId: true, ownerId: true, isActive: true } });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found" };
  if (!admin && actor.roles.includes("VENDOR") && salon.ownerId !== actor.userId) {
    fail(403, "SALON_ACCESS_DENIED", "You do not have access to this salon.");
  }
  if (!admin && !actor.roles.includes("VENDOR")) {
    fail(403, "DIRECT_BOOKING_ACCESS_DENIED", "Only authorized vendor users can configure direct booking.");
  }
  return salon;
}

async function resolvePublicLink(slug: string) {
  const link = await prisma.salonBookingLink.findUnique({
    where: { slug },
    include: {
      salon: { include: { address: true, images: true, contacts: true, branches: { where: { isActive: true }, include: { address: true, images: true, contacts: true } } } },
      branch: { include: { address: true, images: true, contacts: true } },
    },
  });
  if (!link) throw { status: 404, code: "BOOKING_LINK_INACTIVE", message: "This booking link is inactive or unavailable." };
  if (!link.isActive || !link.salon.isActive) throw { status: 404, code: "BOOKING_LINK_INACTIVE", message: "This booking link is inactive or unavailable." };
  if (link.salon.parentId) fail(404, "INVALID_BOOKING_LINK", "This booking link must point to a main salon.");
  if (link.branchId && (!link.branch || link.branch.parentId !== link.salonId || !link.branch.isActive)) {
    fail(404, "BOOKING_BRANCH_INACTIVE", "The linked branch is inactive or unavailable.");
  }
  const [bookingFeatureEnabled, enabledMenuIds] = await Promise.all([
    hasFeature(link.salon.ownerId, "booking_management"),
    subscriptionMenuIds(link.salon.ownerId, "VENDOR"),
  ]);
  if (!bookingFeatureEnabled) {
    throw { status: 403, code: "MODULE_DISABLED", message: "This module is not enabled for your salon.", module: "booking_management" };
  }
  if (Array.isArray(enabledMenuIds)) {
    const bookingMenu = await prisma.menu.findFirst({
      where: { path: "/bookings", parentId: null },
      select: { id: true },
    });
    if (bookingMenu && !enabledMenuIds.includes(bookingMenu.id)) {
      throw { status: 403, code: "MODULE_DISABLED", message: "This module is not enabled for your salon.", module: "booking_management" };
    }
  }
  return link;
}

async function resolvePublicLocation(link: any, branchId?: string) {
  const branchEnabled = await isBranchModuleEnabledForSalon(link.salonId);
  if (link.branchId && branchEnabled) {
    if (branchId && branchId !== link.branchId) fail(400, "INVALID_BOOKING_BRANCH", "This booking link is restricted to another branch.");
    return { branchId: link.branchId, salonIds: [link.branchId] };
  }
  if (!branchEnabled) {
    const branches = await prisma.salon.findMany({ where: { parentId: link.salonId, isActive: true }, select: { id: true } });
    return { branchId: null, salonIds: [link.salonId, ...branches.map((branch) => branch.id)] };
  }
  if (branchId) {
    const branch = link.salon.branches.find((item: any) => item.id === branchId);
    if (!branch) fail(400, "INVALID_BOOKING_BRANCH", "The selected branch does not belong to this salon.");
    return { branchId, salonIds: [branchId] };
  }
  return { branchId: null, salonIds: [link.salonId] };
}

async function getLocationServices(link: any, location: { branchId: string | null; salonIds: string[] }) {
  let services = await prisma.service.findMany({
    where: { salonId: { in: location.salonIds }, isActive: true },
    select: { id: true, name: true, description: true, basePrice: true, baseDuration: true, images: { select: { url: true } } },
    orderBy: { name: "asc" },
  });
  if (!services.length && link.branchId) {
    services = await prisma.service.findMany({
      where: { salonId: link.salonId, isActive: true },
      select: { id: true, name: true, description: true, basePrice: true, baseDuration: true, images: { select: { url: true } } },
      orderBy: { name: "asc" },
    });
  }
  if (!services.length && location.branchId) {
    services = await prisma.service.findMany({
      where: { salonId: link.salonId, isActive: true },
      select: { id: true, name: true, description: true, basePrice: true, baseDuration: true, images: { select: { url: true } } },
      orderBy: { name: "asc" },
    });
  }
  return services;
}

async function publicStaff(staffIds: string[], date: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  return db.salonStaff.findMany({
    where: { id: { in: staffIds }, isActive: true },
    select: {
      id: true, salonId: true, role: true,
      availabilityStatus: true,
      availabilityStatusBeforeBusy: true,
      slotBlocks: {
        where: { date: new Date(`${date}T00:00:00.000Z`) },
        select: { startTime: true, endTime: true },
      },
      attendances: {
        where: { date: new Date(`${date}T00:00:00.000Z`) },
        select: { status: true, checkOutTime: true },
      },
      user: { select: { id: true, firstName: true, lastName: true } },
      staffProfile: {
        select: {
          workingSchedule: {
            select: { workingDays: true, weeklyOffDays: true, shiftStartTime: true, shiftEndTime: true, breakStartTime: true, breakEndTime: true, appointmentAvailability: true, isActive: true, maximumDailyBookings: true },
          },
          employmentStatus: true,
          serviceAssignments: { select: { serviceId: true } },
        },
      },
    },
  });
}

async function notifyDirectBooking(link: any, booking: any, customerMobile: string) {
  try {
    const connection = await prisma.whatsAppConnection.findFirst({
      where: { salonId: link.salonId, status: "CONNECTED" },
      orderBy: { updatedAt: "desc" },
    });
    if (!connection) return;
    const token = decrypt(connection.encryptedAccessToken);
    const provider = new MetaWhatsAppProvider(token, connection.phoneNumberId, connection.businessAccountId, connection.apiVersion);
    const appointmentDate = booking.appointmentLocalDate
      ?? getLocalDateTimeParts(booking.bookingDate, customerDiscoveryConfig.timeZone).date;
    const message = `Booking confirmed with ${link.salon.name}. Booking ID: ${booking.bookingNumber || booking.id}. Date: ${appointmentDate}.`;
    await provider.sendTextMessage(customerMobile.replace(/^\+/, ""), message);
  } catch (_error) {
    // Public booking creation must remain successful when optional notifications are unavailable.
  }
}

export const directBookingService = {
  async getOwnerLink(actor: Actor, salonId: string) {
    await assertVendorSalon(actor, salonId);
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(salonId);
    const savedLinks = await prisma.salonBookingLink.findMany({
      where: { salonId },
      include: { branch: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });
    const links = branchModuleEnabled ? savedLinks : savedLinks.filter((item) => item.branchId === null);
    return {
      links,
      link: links.find((item) => item.branchId === null) ?? links[0] ?? null,
      publicUrls: links.map((item) => ({
        id: item.id,
        branchId: item.branchId,
        publicUrl: `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/book/${item.slug}`,
      })),
    };
  },

  async upsertOwnerLink(actor: Actor, salonId: string, payload: any) {
    const salon = await assertVendorSalon(actor, salonId);
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(salonId);
    const branchId = branchModuleEnabled ? payload.branchId ?? null : null;
    if (branchId) {
      const branch = await prisma.salon.findUnique({ where: { id: branchId }, select: { id: true, parentId: true, isActive: true } });
      if (!branch || branch.parentId !== salonId || !branch.isActive) fail(400, "INVALID_BOOKING_BRANCH", "The selected branch does not belong to this salon.");
    }
    const existing = await prisma.salonBookingLink.findFirst({ where: { salonId, branchId } });
    const data = {
      isActive: payload.isActive ?? true,
      whatsappMessage: payload.whatsappMessage === undefined ? existing?.whatsappMessage ?? null : payload.whatsappMessage,
      branchId,
    };
    const link = existing
      ? await prisma.salonBookingLink.update({ where: { id: existing.id }, data })
      : await prisma.salonBookingLink.create({ data: { ...data, salonId, slug: await (async () => {
        for (let i = 0; i < 5; i += 1) {
          const slug = generateSlug(salon.name);
          if (!await prisma.salonBookingLink.findUnique({ where: { slug } })) return slug;
        }
        throw { status: 409, code: "SLUG_GENERATION_FAILED", message: "Unable to generate a unique booking link." };
      })() } });
    return { link, publicUrl: `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/book/${link.slug}` };
  },

  async regenerateOwnerLink(actor: Actor, linkId: string) {
    const link = await prisma.salonBookingLink.findUnique({ where: { id: linkId }, include: { salon: { select: { id: true, name: true, ownerId: true } } } });
    if (!link) throw { status: 404, code: "BOOKING_LINK_NOT_FOUND", message: "Booking link not found." };
    await assertVendorSalon(actor, link.salonId);
    let slug = generateSlug(link.salon.name);
    while (await prisma.salonBookingLink.findUnique({ where: { slug } })) slug = generateSlug(link.salon.name);
    const updated = await prisma.salonBookingLink.update({ where: { id: linkId }, data: { slug } });
    return { link: updated, publicUrl: `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/book/${updated.slug}` };
  },

  async setOwnerLinkStatus(actor: Actor, linkId: string, isActive: boolean) {
    const link = await prisma.salonBookingLink.findUnique({ where: { id: linkId }, select: { id: true, salonId: true } });
    if (!link) throw { status: 404, code: "BOOKING_LINK_NOT_FOUND", message: "Booking link not found." };
    await assertVendorSalon(actor, link.salonId);
    return prisma.salonBookingLink.update({ where: { id: linkId }, data: { isActive } });
  },

  async whatsappShare(actor: Actor, linkId: string) {
    const link = await prisma.salonBookingLink.findUnique({ where: { id: linkId }, include: { salon: { select: { id: true, name: true, ownerId: true } } } });
    if (!link) throw { status: 404, code: "BOOKING_LINK_NOT_FOUND", message: "Booking link not found." };
    await assertVendorSalon(actor, link.salonId);
    const url = `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/book/${link.slug}`;
    const message = link.whatsappMessage?.trim() || `Hello! Welcome to ${link.salon.name}.\n\nYou can now book your appointment directly with us using the link below.\n\nBook your appointment:\n${url}\n\nWe look forward to serving you!`;
    const desktopUrl = `https://web.whatsapp.com/send?text=${encodeURIComponent(message)}`;
    const mobileUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
    return { url, message, desktopUrl, mobileUrl };
  },

  async getAdminStats(actor: Actor) {
    const isAdmin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
    const linkScope = isAdmin ? {} : { salon: { ownerId: actor.userId } };
    const bookingScope = isAdmin ? {} : { salon: { ownerId: actor.userId } };
    const [activeLinks, totalBookings, whatsappBookings, guestBookings, onlinePayments, payLaterBookings] = await Promise.all([
      prisma.salonBookingLink.count({ where: { isActive: true, ...linkScope } }),
      prisma.booking.count({ where: { bookingLinkId: { not: null }, ...bookingScope } }),
      prisma.booking.count({ where: { bookingLinkId: { not: null }, bookingSource: "WHATSAPP" as any, ...bookingScope } }),
      prisma.booking.count({ where: { bookingLinkId: { not: null }, guestBooking: { not: Prisma.DbNull }, ...bookingScope } }),
      prisma.payment.count({ where: { method: "RAZORPAY", status: "COMPLETED", booking: bookingScope } }),
      prisma.booking.count({ where: { bookingLinkId: { not: null }, payments: { some: { method: "CASH", status: "PENDING" } }, ...bookingScope } }),
    ]);
    return {
      totalDirectLinkBookings: totalBookings,
      whatsappGeneratedBookings: whatsappBookings,
      guestBookings,
      onlinePayments,
      payAtSalonBookings: payLaterBookings,
      activeBookingLinks: activeLinks,
      bookingConversionRate: activeLinks ? Math.round((totalBookings / activeLinks) * 100) : 0,
    };
  },

  async getPublicBooking(slug: string) {
    const link = await resolvePublicLink(slug);
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(link.salonId);
    const selected = branchModuleEnabled ? link.branch ?? link.salon : link.salon;
    const branches = branchModuleEnabled ? link.salon.branches : [];
    const razorpay = await publicConfiguration("VENDOR", link.salon.ownerId);
    const availablePaymentOptions: Array<"pay_later" | "pay_online"> = ["pay_later"];
    if (razorpay.enabled) availablePaymentOptions.push("pay_online");
    return {
      salon: {
        id: link.salon.id, name: link.salon.name, description: link.salon.description,
        logo: link.salon.images[0]?.url ?? null, images: link.salon.images.map((image: any) => image.url),
        address: selected.address, contact: selected.contacts.find((item: any) => item.isPrimary) ?? selected.contacts[0] ?? null,
        timings: selected.timings,
        cancellationPolicy: "Appointments can be cancelled from the salon booking management system.",
      },
      branches: branches.map((branch: any) => ({ id: branch.id, name: branch.name, address: branch.address, timings: branch.timings })),
      availablePaymentOptions,
      bookingLink: { slug: link.slug, isActive: link.isActive, branchId: branchModuleEnabled ? link.branchId : null },
    };
  },

  async getPublicServices(slug: string, branchId?: string) {
    const link = await resolvePublicLink(slug);
    const location = await resolvePublicLocation(link, branchId);
    const services = await getLocationServices(link, location);
    return { branchId: location.branchId, services: services.map((service) => ({ id: service.id, name: service.name, description: service.description, price: service.basePrice, duration: service.baseDuration, image: service.images[0]?.url ?? null })) };
  },

  async getPublicStaff(slug: string, branchId: string | undefined, serviceIds: string[]) {
    const link = await resolvePublicLink(slug);
    const location = await resolvePublicLocation(link, branchId);
    const staffRows = await prisma.salonStaff.findMany({
      where: { salonId: { in: location.salonIds }, isActive: true },
      select: { id: true, salonId: true, role: true, user: { select: { firstName: true, lastName: true } }, staffProfile: { select: { serviceAssignments: { select: { serviceId: true } }, workingSchedule: { select: { appointmentAvailability: true, isActive: true, workingDays: true, weeklyOffDays: true, shiftStartTime: true, shiftEndTime: true } } } } },
      orderBy: { createdAt: "asc" },
    });
    const unique = new Map<string, any>();
    for (const staff of staffRows) {
      const assignments = staff.staffProfile?.serviceAssignments.map((item) => item.serviceId) ?? [];
      if (serviceIds.length && assignments.length && !serviceIds.every((id) => assignments.includes(id))) continue;
      const schedule = staff.staffProfile?.workingSchedule;
      if (schedule && (!schedule.isActive || schedule.appointmentAvailability === false)) continue;
      unique.set(staff.id, { id: staff.id, name: fullName(staff.user), designation: staff.role, appointmentAvailable: true });
    }
    return { branchId: location.branchId, staff: [{ id: "ANY_AVAILABLE", name: "Any Available Staff", designation: null, appointmentAvailable: true }, ...unique.values()] };
  },

  async getPublicAvailability(slug: string, params: any) {
    const link = await resolvePublicLink(slug);
    const location = await resolvePublicLocation(link, params.branchId);
    const serviceIds = String(params.serviceIds).split(",").filter(Boolean);
    const locationServices = await getLocationServices(link, location);
    const services = locationServices.filter((service) => serviceIds.includes(service.id));
    if (!services.length || services.length !== new Set(serviceIds).size) fail(400, "INVALID_DIRECT_BOOKING_SERVICES", "One or more selected services are unavailable.");
    const durationByService = new Map(services.map((service) => [service.id, service.baseDuration]));
    const duration = serviceIds.reduce((sum, id) => sum + (durationByService.get(id) ?? 0), 0);
    const date = String(params.appointmentDate ?? params.date);
    const timeZone = customerDiscoveryConfig.timeZone;
    const { start: dayStart, end: dayEnd } = getLocalDateBounds(date, timeZone);
    const weekday = getLocalWeekday(date, timeZone);
    const dayName = weekday.toLowerCase();

    const venue = location.branchId
      ? await prisma.salon.findUnique({ where: { id: location.branchId }, select: { id: true, name: true, timings: true } })
      : link.salon;
    const dayTiming = getApplicableWorkingHoursForDay(
      link.salon.timings,
      location.branchId ? venue?.timings : undefined,
      weekday,
    );
    if (!dayTiming) {
      throw { status: 409, code: "WORKING_HOURS_NOT_CONFIGURED", message: "Working hours are not configured for this salon or branch." };
    }
    if (!dayTiming.isOpen) {
      return {
        branchId: location.branchId,
        branch: location.branchId && venue ? { id: venue.id, name: venue.name } : null,
        date,
        appointmentDate: date,
        openingTime: dayTiming.openTime,
        closingTime: dayTiming.closeTime,
        durationMinutes: duration,
        slotIntervalMinutes: customerDiscoveryConfig.bookingSlotIntervalMinutes,
        availableSlots: [],
        slots: [],
        ...(params.includeStaffAvailability === true ? { staffAvailability: [] } : {}),
      };
    }
    const workOpen = dayTiming.openTime;
    const workClose = dayTiming.closeTime;
    if (!workOpen || !workClose || workClose <= workOpen) {
      throw { status: 409, code: "WORKING_HOURS_NOT_CONFIGURED", message: "Working hours are not configured correctly for this salon or branch." };
    }

    const requestedStaffId = typeof params.staffId === "string" ? params.staffId.trim() : "";
    const selectedStaffId = requestedStaffId && !["ANY_AVAILABLE", "ANY"].includes(requestedStaffId.toUpperCase())
      ? requestedStaffId
      : undefined;
    let staffFilter: any = { salonId: { in: location.salonIds }, isActive: true };
    if (selectedStaffId) staffFilter.id = selectedStaffId;
    const staffRows = await publicStaff(await (async () => (await prisma.salonStaff.findMany({ where: staffFilter, select: { id: true } })).map((item) => item.id))(), date);
    const eligible = staffRows;
    if (selectedStaffId && !eligible.length) {
      fail(400, "INVALID_BOOKING_STAFF", "Selected staff member is inactive or does not belong to this salon.");
    }

    const eligibleStaffIds = eligible.map((staff) => staff.id);
    const bookings = eligibleStaffIds.length
      ? await prisma.booking.findMany({
        where: {
          staffId: { in: eligibleStaffIds },
          bookingDate: { gte: new Date(dayStart.getTime() - 24 * 60 * 60_000), lt: dayEnd },
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
        },
        include: { services: { include: { service: true, combo: true } } },
      })
      : [];
    const now = Date.now();
    const includeStaffAvailability = params.includeStaffAvailability === true
      || params.includeStaffAvailability === "true";
    const slots: Array<{
      start: string;
      end: string;
      available: boolean;
      staffAvailability?: Array<{ staffId: string; status: "AVAILABLE" | "BUSY" | "UNAVAILABLE" }>;
    }> = [];
    for (const { start, end } of generateWorkingTimeSlots(
      workOpen,
      workClose,
      duration,
      customerDiscoveryConfig.bookingSlotIntervalMinutes,
    )) {
      const startAt = localDateTimeToUtc(date, start, timeZone);
      const endAt = localDateTimeToUtc(date, end, timeZone);
      const hoursViolation = getWorkingHoursViolation(
        dayTiming,
        startAt,
        duration + customerDiscoveryConfig.bookingBufferMinutes,
        timeZone,
      );
      if (hoursViolation) {
        slots.push({ start, end, available: false });
        continue;
      }
      if (includeStaffAvailability) {
        const staffAvailability = eligible.map((staff) => ({
          staffId: staff.id,
          status: getPublicStaffSlotStatus(
            staff,
            serviceIds,
            dayName,
            startAt,
            endAt,
            bookings,
            start,
            end,
            dayStart,
            dayEnd,
            startAt.getTime() >= now && isWithinMaximumAdvanceBookingWindow(startAt, now),
          ),
        }));
        slots.push({ start, end, available: staffAvailability.some((item) => item.status === "AVAILABLE"), staffAvailability });
      } else {
        const available = startAt.getTime() >= now
          && isWithinMaximumAdvanceBookingWindow(startAt, now)
          && Boolean(findAvailablePublicStaff(
          eligible,
          serviceIds,
          dayName,
          startAt,
          endAt,
          bookings,
          start,
          end,
          dayStart,
          dayEnd,
        ));
        slots.push({ start, end, available });
      }
    }
    const staffAvailability = includeStaffAvailability
      ? eligible.map((staff) => ({
        staffId: staff.id,
        staffName: fullName(staff.user),
        slots: slots.map((slot) => ({
          startTime: slot.start,
          endTime: slot.end,
          status: slot.staffAvailability?.find((item) => item.staffId === staff.id)?.status ?? "UNAVAILABLE",
          bookingId: null,
        })),
      }))
      : undefined;
    return {
      branchId: location.branchId,
      branch: location.branchId && venue ? { id: venue.id, name: venue.name } : null,
      date,
      appointmentDate: date,
      openingTime: workOpen,
      closingTime: workClose,
      durationMinutes: duration,
      slotIntervalMinutes: customerDiscoveryConfig.bookingSlotIntervalMinutes,
      availableSlots: slots.filter((slot) => slot.available).map(({ start, end }) => ({ startTime: start, endTime: end, available: true })),
      slots,
      ...(staffAvailability ? { staffAvailability } : {}),
    };
  },

  async checkCustomer(slugOrSalonId: string, payload: any) {
    const salonId = payload.salonId;
    const salon = await prisma.salon.findUnique({ where: { id: salonId }, select: { id: true, isActive: true } });
    if (!salon || !salon.isActive) fail(404, "SALON_NOT_FOUND", "Salon not found.");
    const customer = await findSalonCustomerByMobile(salonId, payload.mobile);
    return { salonId, exists: Boolean(customer), canContinueWithoutDetails: Boolean(customer) };
  },

  async createGuestBooking(payload: any, ip: string) {
    const link = await resolvePublicLink(payload.slug);
    const location = await resolvePublicLocation(link, payload.branchId ?? undefined);
    const branchId = location.branchId;

    const serviceIds: string[] = payload.services.map((item: any) => item.serviceId);
    const locationServices = await getLocationServices(link, location);
    const services = locationServices.filter((service) => serviceIds.includes(service.id));
    if (services.length !== new Set(serviceIds).size) fail(400, "INVALID_DIRECT_BOOKING_SERVICES", "One or more selected services are unavailable.");
    const requestedStaffId = typeof payload.staffId === "string" ? payload.staffId.trim() : "";
    const selectedStaffId = requestedStaffId && !["ANY_AVAILABLE", "ANY"].includes(requestedStaffId.toUpperCase())
      ? requestedStaffId
      : undefined;

    const staffRows = await prisma.salonStaff.findMany({
      where: {
        salonId: { in: location.salonIds },
        isActive: true,
        ...(selectedStaffId ? { id: selectedStaffId } : {}),
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        salonId: true,
        availabilityStatus: true,
        availabilityStatusBeforeBusy: true,
        slotBlocks: {
          where: { date: new Date(`${String(payload.bookingDate).slice(0, 10)}T00:00:00.000Z`) },
          select: { startTime: true, endTime: true },
        },
        attendances: {
          where: { date: new Date(`${String(payload.bookingDate).slice(0, 10)}T00:00:00.000Z`) },
          select: { status: true, checkOutTime: true },
        },
        staffProfile: {
          select: {
            serviceAssignments: { select: { serviceId: true } },
            employmentStatus: true,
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
              },
            },
          },
        },
      },
    });

    const timeZone = customerDiscoveryConfig.timeZone;
    const startTime = normalizeWorkingTime(payload.startTime);
    if (!startTime) throw { status: 400, code: "INVALID_BOOKING_TIME", message: "The selected date and time are invalid." };
    const bookingDateTime = localDateTimeToUtc(payload.bookingDate, startTime, timeZone);
    if (Number.isNaN(bookingDateTime.getTime()) || bookingDateTime <= new Date()) fail(400, "INVALID_BOOKING_SLOT", "The selected date and time are invalid.");
    if (!isWithinMaximumAdvanceBookingWindow(bookingDateTime)) {
      fail(400, "BOOKING_TOO_FAR_IN_ADVANCE", `Bookings can be made up to ${customerDiscoveryConfig.maximumAdvanceBookingDays} days in advance.`);
    }
    const durationByService = new Map(services.map((service) => [service.id, service.baseDuration]));
    const duration = serviceIds.reduce((sum, id) => sum + (durationByService.get(id) ?? 0), 0);
    const endTime = new Date(bookingDateTime.getTime() + duration * 60000);
    const endMinutes = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3)) + duration;
    const localEndTime = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
    const venue = branchId
      ? link.salon.branches.find((branch: any) => branch.id === branchId)
      : link.salon;
    if (!venue) {
      throw { status: 409, code: "WORKING_HOURS_NOT_CONFIGURED", message: "Working hours are not configured for this salon or branch." };
    }
    const weekday = getLocalWeekday(payload.bookingDate, timeZone);
    const dayTiming = getApplicableWorkingHoursForDay(
      link.salon.timings,
      branchId ? venue.timings : undefined,
      weekday,
    );
    const hoursViolation = getWorkingHoursViolation(
      dayTiming,
      bookingDateTime,
      duration + customerDiscoveryConfig.bookingBufferMinutes,
      timeZone,
    );
    if (hoursViolation === "SALON_CLOSED") {
      fail(400, "SALON_CLOSED", "The salon is closed on the selected date.");
    }
    if (hoursViolation === "WORKING_HOURS_NOT_CONFIGURED") {
      fail(409, "WORKING_HOURS_NOT_CONFIGURED", "Working hours are not configured for this salon or branch.");
    }
    if (hoursViolation) {
      fail(400, "BOOKING_OUTSIDE_SALON_HOURS", "Selected appointment time is outside working hours.");
    }

    const candidateStaffIds = staffRows.map(({ id }) => id);
    const candidateBookings = candidateStaffIds.length
      ? await prisma.booking.findMany({
        where: {
          staffId: { in: candidateStaffIds },
          bookingDate: {
            gte: new Date(bookingDateTime.getTime() - 24 * 60 * 60_000),
            lt: new Date(bookingDateTime.getTime() + 24 * 60 * 60_000),
          },
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
        },
        include: { services: { include: { service: true, combo: true } } },
      })
      : [];
    const weekdayName = weekday.toLowerCase();
    const { start: dayStart, end: dayEnd } = getLocalDateBounds(payload.bookingDate, timeZone);
    const staff = findAvailablePublicStaff(
      staffRows,
      serviceIds,
      weekdayName,
      bookingDateTime,
      endTime,
      candidateBookings,
      startTime,
      localEndTime,
      dayStart,
      dayEnd,
    );
    if (!staff) {
      if (selectedStaffId) {
        throw { status: 409, code: "STAFF_UNAVAILABLE", message: "The selected staff member is not available for all selected services at this time." };
      }
      throw { status: 409, code: "NO_AVAILABLE_STAFF", message: "No active staff member is available for all selected services at this time." };
    }

    const lockKey = `lock:booking:staff:${staff.id}:date:${payload.bookingDate}`;
    const locked = await acquireLock(lockKey, 15000);
    if (!locked) fail(409, "BOOKING_SLOT_LOCKED", "This slot is currently being booked. Please try again.");
    const mobile = normalizeMobile(payload.customer.mobile);

    try {
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SalonStaff" WHERE "id" = ${staff!.id} FOR UPDATE`);
        const [currentVenue, currentSalon, currentStaff, currentServices, conflicts] = await Promise.all([
          tx.salon.findUnique({
            where: { id: branchId ?? link.salonId },
            select: { id: true, isActive: true, timings: true },
          }),
          branchId
            ? tx.salon.findUnique({ where: { id: link.salonId }, select: { timings: true } })
            : Promise.resolve(null),
          tx.salonStaff.findUnique({
            where: { id: staff!.id },
            select: {
              id: true,
              isActive: true,
              availabilityStatus: true,
              availabilityStatusBeforeBusy: true,
              slotBlocks: {
                where: { date: new Date(`${String(payload.bookingDate).slice(0, 10)}T00:00:00.000Z`) },
                select: { startTime: true, endTime: true },
              },
              attendances: {
                where: { date: new Date(`${String(payload.bookingDate).slice(0, 10)}T00:00:00.000Z`) },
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
          tx.service.findMany({
            where: { id: { in: [...new Set(serviceIds)] }, isActive: true },
            select: { id: true, name: true, basePrice: true, baseDuration: true },
          }),
          tx.booking.findMany({
            where: {
              staffId: staff!.id,
              bookingDate: {
                gte: new Date(dayStart.getTime() - 24 * 60 * 60_000),
                lt: dayEnd,
              },
              status: { notIn: ["CANCELLED", "NO_SHOW"] },
            },
            include: { services: { include: { service: true, combo: true } } },
          }),
        ]);
        if (!currentVenue || !currentVenue.isActive || !currentStaff
          || currentServices.length !== new Set(serviceIds).size) {
          throw { status: 409, code: "BOOKING_AVAILABILITY_CHANGED", message: "Booking details changed while saving. Refresh availability and try again." };
        }
        const currentDurationByService = new Map(currentServices.map((service) => [service.id, service.baseDuration]));
        const currentDuration = Math.max(1, serviceIds.reduce((sum, id) => sum + (currentDurationByService.get(id) ?? 0), 0));
        const currentEndTime = new Date(bookingDateTime.getTime() + currentDuration * 60_000);
        const currentEndMinutes = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3)) + currentDuration;
        const currentLocalEndTime = `${String(Math.floor(currentEndMinutes / 60)).padStart(2, "0")}:${String(currentEndMinutes % 60).padStart(2, "0")}`;
        const currentDayTiming = getApplicableWorkingHoursForDay(
          currentSalon?.timings ?? (branchId ? link.salon.timings : currentVenue.timings),
          branchId ? currentVenue.timings : undefined,
          weekday,
        );
        const currentHoursViolation = getWorkingHoursViolation(
          currentDayTiming,
          bookingDateTime,
          currentDuration + customerDiscoveryConfig.bookingBufferMinutes,
          timeZone,
        );
        const currentWeekday = getLocalWeekday(payload.bookingDate, timeZone).toLowerCase();
        const finalStaff = currentStaff.isActive
          ? findAvailablePublicStaff(
            [currentStaff],
            serviceIds,
            currentWeekday,
            bookingDateTime,
            currentEndTime,
            conflicts,
            startTime,
            currentLocalEndTime,
            dayStart,
            dayEnd,
          )
          : undefined;
        if (currentHoursViolation || !finalStaff) {
          throw { status: 409, code: "BOOKING_SLOT_UNAVAILABLE", message: "The selected slot is no longer available." };
        }
        const currentServiceById = new Map(currentServices.map((service) => [service.id, service]));
        const totalAmount = serviceIds.reduce((sum, id) => sum + (currentServiceById.get(id)?.basePrice ?? 0), 0);
        if (payload.idempotencyKey) {
          const duplicate = await tx.booking.findFirst({
            where: {
              bookingLinkId: link.id,
              guestBooking: { path: ["idempotencyKey"], equals: payload.idempotencyKey },
            },
            select: { id: true },
          });
          if (duplicate) fail(409, "DUPLICATE_DIRECT_BOOKING", "This booking request has already been submitted.");
        }

        const { customer } = await resolveSalonCustomer(tx, link.salonId, {
          mobile: payload.customer.mobile,
          countryCode: "+91",
          firstName: payload.customer.firstName,
          lastName: payload.customer.lastName,
          gender: payload.customer.gender,
          address: payload.customer.address,
          dob: dobFromAge(payload.customer.age),
        });

        const validatedCoupon = payload.couponCode
          ? await validateCoupon(customer.id, {
            code: String(payload.couponCode),
            salonId: link.salonId,
            branchId: branchId ?? undefined,
            serviceIds,
            amount: totalAmount,
            vendorId: link.salon.ownerId,
            bookingType: BookingMedium.ONLINE,
            paymentMethod: payload.paymentMethod === "pay_online" ? PaymentMethod.RAZORPAY : PaymentMethod.CASH,
          }, tx)
          : null;
        const discountAmount = validatedCoupon?.discountAmount ?? 0;
        const finalAmount = Math.max(0, Math.round((totalAmount - discountAmount) * 100) / 100);
        if (payload.paymentMethod === "pay_online" && finalAmount <= 0) {
          fail(400, "COUPON_ZERO_PAYABLE_USE_PAY_LATER", "The coupon covers the full amount. Select pay at salon to complete this booking.");
        }

        const bookingNumber = `ZP-${new Date().getUTCFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
        const source = payload.source === "WHATSAPP" ? "WHATSAPP" : "DIRECT_LINK";

        const booking = await tx.booking.create({
          data: {
            bookingNumber,
            bookingLinkId: link.id,
            salonId: link.salonId,
            branchId,
            customerId: customer.id,
            staffId: finalStaff.id,
            bookingDate: bookingDateTime,
            status: BookingStatus.PENDING,
            medium: BookingMedium.ONLINE,
            bookingSource: source as any,
            totalAmount,
            couponId: validatedCoupon?.coupon.id ?? null,
            finalAmount,
            discountAmount,
            discount: totalAmount > 0 ? discountAmount / totalAmount * 100 : 0,
            taxableAmount: finalAmount,
            cgstAmount: 0,
            sgstAmount: 0,
            igstAmount: 0,
            totalTaxAmount: 0,
            guestBooking: {
              mobile,
              firstName: payload.customer.firstName ?? null,
              lastName: payload.customer.lastName ?? null,
              gender: payload.customer.gender ?? null,
              age: payload.customer.age ?? null,
              address: payload.customer.address ?? null,
              customerType: payload.customer.customerType ?? "new",
              idempotencyKey: payload.idempotencyKey ?? null,
              ip,
            },
            services: {
              create: serviceIds.map((serviceId) => {
                const service = currentServiceById.get(serviceId)!;
                return {
                  serviceId: service.id,
                  name: service.name,
                  price: service.basePrice,
                  quantity: 1,
                };
              }),
            },
          },
        });
        if (validatedCoupon) {
          await tx.couponRedemption.create({
            data: {
              couponId: validatedCoupon.coupon.id,
              customerId: customer.id,
              bookingId: booking.id,
              amount: validatedCoupon.discountAmount,
              discountType: validatedCoupon.coupon.discountType,
              discountValue: validatedCoupon.coupon.discountValue,
              eligibleSubtotal: totalAmount,
              status: "APPLIED",
              redeemedAt: null,
            },
          });
        }
        const bookingResponse = {
          ...booking,
          ...getBookingAppointmentTimeFields({
            bookingDate: booking.bookingDate,
            services: serviceIds.map((serviceId) => ({
              quantity: 1,
              service: { baseDuration: currentServiceById.get(serviceId)!.baseDuration },
            })),
          }, timeZone),
        };

        if (payload.paymentMethod === "pay_later") {
          await tx.payment.create({
            data: { bookingId: booking.id, amount: finalAmount, method: PaymentMethod.CASH, paymentMode: BillingPaymentMode.MANUAL, status: PaymentStatus.PENDING },
          });
          return { booking: bookingResponse, payment: { method: "pay_later", status: "PENDING" }, checkout: null };
        }

        const { client, config } = await createRazorpayClient("VENDOR", link.salon.ownerId);
        const order = await client.orders.create({
          amount: Math.round(finalAmount * 100),
          currency: "INR",
          receipt: bookingNumber,
          notes: { bookingId: booking.id, salonId: link.salonId, bookingSource: source },
        });
        await tx.payment.create({
          data: { bookingId: booking.id, amount: finalAmount, method: PaymentMethod.RAZORPAY, paymentMode: BillingPaymentMode.ONLINE, status: PaymentStatus.PENDING, transactionId: order.id },
        });
        return {
          booking: bookingResponse,
          payment: { method: "pay_online", status: "PENDING" },
          checkout: { keyId: config.keyId, orderId: order.id, amount: order.amount, currency: order.currency },
        };
      }, { isolationLevel: "Serializable" });
      await publishBookingSlotChange(result.booking.id);
      await notifyDirectBooking(link, result.booking, mobile);
      return result;
    } finally {
      await releaseLock(lockKey);
    }
  },

  async verifyPublicPayment(payload: any) {
    const booking = await prisma.booking.findUnique({
      where: { id: payload.bookingId },
      include: { salon: { select: { ownerId: true } }, bookingLink: { select: { isActive: true } } },
    });
    if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    if (!booking.bookingLink?.isActive) throw { status: 400, code: "BOOKING_LINK_INACTIVE", message: "This booking link is inactive." };
    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW) {
      fail(409, "BOOKING_NOT_PAYABLE", "Cancelled bookings cannot accept payments.");
    }
    const { config } = await createRazorpayClient("VENDOR", booking.salon.ownerId);
    const payment = await prisma.payment.findFirst({
      where: {
        bookingId: booking.id,
        transactionId: { in: [payload.razorpayOrderId, payload.razorpayPaymentId] },
        method: PaymentMethod.RAZORPAY,
      },
    });
    if (!payment) throw { status: 404, code: "PAYMENT_NOT_FOUND", message: "Payment transaction not found." };
    const expected = crypto.createHmac("sha256", config.keySecret).update(`${payload.razorpayOrderId}|${payload.razorpayPaymentId}`).digest("hex");
    const supplied = Buffer.from(payload.razorpaySignature, "hex");
    const expectedBytes = Buffer.from(expected, "hex");
    if (supplied.length !== expectedBytes.length || !crypto.timingSafeEqual(expectedBytes, supplied)) {
      fail(400, "PAYMENT_VERIFICATION_FAILED", "Payment signature verification failed.");
    }
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(booking.salonId);
    const confirmedPayment = await prisma.$transaction(async (tx) => {
      if (booking.staffId) {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SalonStaff" WHERE "id" = ${booking.staffId} FOR UPDATE`);
      }
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${booking.id} FOR UPDATE`);
      const currentBooking = await tx.booking.findUnique({
        where: { id: booking.id },
        include: {
          services: {
            where: { status: { not: "CANCELLED" } },
            include: {
              service: { select: { baseDuration: true } },
              combo: { select: { duration: true, items: { select: { serviceId: true } } } },
            },
          },
        },
      });
      if (!currentBooking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      if (currentBooking.staffId !== booking.staffId
        || currentBooking.salonId !== booking.salonId
        || currentBooking.branchId !== booking.branchId
        || currentBooking.bookingDate.getTime() !== booking.bookingDate.getTime()) {
        fail(409, "BOOKING_AVAILABILITY_CHANGED", "Booking assignment changed. Refresh and retry payment verification.");
      }
      if (currentBooking.status === BookingStatus.CANCELLED || currentBooking.status === BookingStatus.NO_SHOW) {
        fail(409, "BOOKING_NOT_PAYABLE", "Cancelled bookings cannot accept payments.");
      }
      if (currentBooking.status === BookingStatus.PENDING && currentBooking.bookingDate <= new Date()) {
        fail(409, "BOOKING_DATE_PASSED", "A past booking cannot be confirmed.");
      }
      if (currentBooking.status === BookingStatus.PENDING
        && isPendingReservationExpired(currentBooking.createdAt, Number(currentBooking.totalPaid))) {
        fail(409, "BOOKING_RESERVATION_EXPIRED", "The booking request expired before confirmation. Create a new booking to reserve this time.");
      }
      if (currentBooking.status === BookingStatus.PENDING
        && !isWithinMaximumAdvanceBookingWindow(currentBooking.bookingDate)) {
        fail(409, "BOOKING_TOO_FAR_IN_ADVANCE", `Bookings can be confirmed up to ${customerDiscoveryConfig.maximumAdvanceBookingDays} days in advance.`);
      }
      if (currentBooking.status !== BookingStatus.CONFIRMED
        && currentBooking.status !== BookingStatus.CHECKED_IN
        && currentBooking.status !== BookingStatus.IN_PROGRESS
        && currentBooking.staffId) {
        const timeZone = customerDiscoveryConfig.timeZone;
        const start = currentBooking.bookingDate;
        const duration = currentBooking.services.reduce((sum, item) =>
          sum + (item.service?.baseDuration ?? item.combo?.duration ?? customerDiscoveryConfig.bookingSlotIntervalMinutes) * item.quantity, 0);
        const end = new Date(start.getTime() + duration * 60_000);
        const localStart = getLocalDateTimeParts(start, timeZone);
        const localEnd = getLocalDateTimeParts(end, timeZone);
        const { start: dayStart, end: dayEnd } = getLocalDateBounds(localStart.date, timeZone);
        const [salon, branch] = await Promise.all([
          tx.salon.findUnique({ where: { id: currentBooking.salonId }, select: { timings: true, isActive: true } }),
          currentBooking.branchId
            ? tx.salon.findUnique({ where: { id: currentBooking.branchId }, select: { timings: true, isActive: true, parentId: true } })
            : Promise.resolve(null),
        ]);
        if (!salon?.isActive || (currentBooking.branchId
          && (!branch?.isActive || branch.parentId !== currentBooking.salonId))) {
          fail(409, "BOOKING_SLOT_UNAVAILABLE", "The selected salon or branch is no longer available.");
        }
        const workingHours = getApplicableWorkingHoursForDay(
          salon?.timings,
          currentBooking.branchId ? branch?.timings : undefined,
          localStart.weekday,
        );
        if (getWorkingHoursViolation(workingHours, start, duration + customerDiscoveryConfig.bookingBufferMinutes, timeZone)) {
          fail(409, "BOOKING_SLOT_UNAVAILABLE", "The selected appointment is no longer within salon or branch hours.");
        }
        const staff = await publicStaff([currentBooking.staffId], localStart.date, tx);
        const conflicts = await tx.booking.findMany({
          where: {
            id: { not: currentBooking.id },
            staffId: currentBooking.staffId,
            bookingDate: { gte: new Date(dayStart.getTime() - 24 * 60 * 60_000), lt: dayEnd },
            status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS, BookingStatus.DONE] },
          },
          include: { services: { include: { service: true, combo: true } } },
        });
        const staffSalon = staff[0]
          ? await tx.salon.findUnique({ where: { id: staff[0].salonId }, select: { id: true, parentId: true } })
          : null;
        const staffInScope = staff[0] && (currentBooking.branchId
          ? staff[0].salonId === currentBooking.branchId
          : staff[0].salonId === currentBooking.salonId
            || (!branchModuleEnabled && staffSalon?.parentId === currentBooking.salonId));
        const serviceIds = [
          ...currentBooking.services.map((item) => item.serviceId).filter((id): id is string => Boolean(id)),
          ...currentBooking.services.flatMap((item) => item.combo?.items.map((service) => service.serviceId) ?? []),
        ];
        const available = Boolean(staffInScope && localEnd.date === localStart.date && findAvailablePublicStaff(
          staff,
          serviceIds,
          localStart.weekday,
          start,
          end,
          conflicts,
          localStart.time,
          localEnd.time,
          dayStart,
          dayEnd,
        ));
        if (!available) {
          fail(409, "BOOKING_SLOT_UNAVAILABLE", "The selected staff member or appointment time is no longer available.");
        }
      }
      const claimed = await tx.payment.updateMany({
        where: { id: payment.id, status: { not: PaymentStatus.COMPLETED } },
        data: { status: PaymentStatus.COMPLETED, transactionId: payload.razorpayPaymentId, completedAt: new Date(), failureReason: null },
      });
      if (claimed.count) {
        await tx.booking.update({
          where: { id: booking.id },
          data: { totalPaid: { increment: payment.amount }, status: BookingStatus.CONFIRMED },
        });
      }
      return tx.payment.findUnique({ where: { id: payment.id } });
    }, { isolationLevel: "Serializable" });
    await publishBookingSlotChange(booking.id);
    return confirmedPayment;
  },
};
