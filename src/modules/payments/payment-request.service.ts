import crypto from "crypto";
import Razorpay from "razorpay";
import { Prisma, PaymentStatus, BillingPaymentMode, PaymentMethod } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { env } from "../../config/env";
import { resolvePaymentAccount, rupeesToMinor, paymentService } from "./payment.service";

type Actor = { userId: string; roles: string[]; salonId?: string };
type RequestInput = { type: "PAYMENT_LINK" | "UPI_QR"; amount?: number; sendVia?: "WHATSAPP" | "SMS" | "NONE"; expiresInMinutes?: number };

function assertEnabled() {
  if (!env.PAYMENT_REQUESTS_ENABLED) throw { status: 503, code: "PAYMENT_REQUESTS_DISABLED", message: "Counter payment requests are not enabled." };
}

async function assertSalonScope(actor: Actor, salonId: string) {
  if (actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN")) return;
  const salon = await prisma.salon.findFirst({
    where: {
      id: salonId,
      OR: [{ ownerId: actor.userId }, { parent: { ownerId: actor.userId } }],
    },
    select: { id: true },
  });
  if (!salon) throw { status: 403, code: "SALON_ACCESS_DENIED", message: "You do not have access to this salon." };
}

export const paymentRequestService = {
  async listInvoice(invoiceId: string, actor: Actor) {
    const invoice = await prisma.billingInvoice.findUnique({ where: { id: invoiceId }, select: { id: true, salonId: true } });
    if (!invoice) throw { status: 404, code: "INVOICE_NOT_FOUND", message: "Invoice not found." };
    await assertSalonScope(actor, invoice.salonId);
    return prisma.paymentRequest.findMany({ where: { invoiceId }, orderBy: { createdAt: "desc" } });
  },

  async listBooking(bookingId: string, actor: Actor) {
    const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, salonId: true } });
    if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    await assertSalonScope(actor, booking.salonId);
    return prisma.paymentRequest.findMany({ where: { bookingId }, orderBy: { createdAt: "desc" } });
  },

  async status(paymentId: string, actor: Actor, refresh: boolean) {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        status: true,
        gatewayStatus: true,
        amount: true,
        methodType: true,
        methodDetails: true,
        capturedAt: true,
        refundedAmount: true,
        booking: { select: { salonId: true } },
        invoice: { select: { salonId: true } },
      },
    });
    if (!payment) throw { status: 404, code: "PAYMENT_NOT_FOUND", message: "Payment not found." };
    const salonId = payment.booking?.salonId ?? payment.invoice?.salonId;
    if (salonId) await assertSalonScope(actor, salonId);
    if (refresh) {
      const gateway = await paymentService.fetchStatus?.(paymentId, { refresh: true });
      if (gateway) return gateway;
    }
    return {
      status: payment.status,
      gatewayStatus: payment.gatewayStatus,
      amount: payment.amount,
      methodType: payment.methodType,
      methodDetails: payment.methodDetails,
      capturedAt: payment.capturedAt,
      refundedAmount: payment.refundedAmount,
    };
  },

  async createInvoice(invoiceId: string, actor: Actor, input: RequestInput, idempotencyKey?: string) {
    assertEnabled();
    const invoice = await prisma.billingInvoice.findUnique({
      where: { id: invoiceId },
      include: { booking: { select: { customerId: true } } },
    });
    if (!invoice) throw { status: 404, code: "INVOICE_NOT_FOUND", message: "Invoice not found." };
    await assertSalonScope(actor, invoice.salonId);
    if (invoice.status === "CANCELLED") throw { status: 409, code: "INVOICE_NOT_PAYABLE", message: "Cancelled invoices cannot accept payments." };
    const balance = Number(invoice.balanceDue);
    if (balance <= 0) throw { status: 409, code: "INVOICE_NOT_PAYABLE", message: "This invoice is fully paid." };
    const amount = input.amount ?? balance;
    if (amount > balance) throw { status: 400, code: "AMOUNT_EXCEEDS_BALANCE", message: "Payment amount exceeds the invoice balance." };
    return this.createForTarget({
      targetType: "invoice",
      targetId: invoiceId,
      salonId: invoice.salonId,
      amount,
      customerName: invoice.customerName,
      customerMobile: invoice.customerMobile,
      actor,
      input,
      idempotencyKey,
    });
  },

  async createBooking(bookingId: string, actor: Actor, input: RequestInput, idempotencyKey?: string) {
    assertEnabled();
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: { customer: { select: { firstName: true, lastName: true, phone: true, countryCode: true } } },
    });
    if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    await assertSalonScope(actor, booking.salonId);
    const balance = Math.max(0, Number(booking.finalAmount) - Number(booking.totalPaid));
    if (balance <= 0) throw { status: 409, code: "BOOKING_ALREADY_PAID", message: "This booking is already fully paid." };
    const amount = input.amount ?? balance;
    if (amount > balance) throw { status: 400, code: "AMOUNT_EXCEEDS_BALANCE", message: "Payment amount exceeds the booking balance." };
    return this.createForTarget({
      targetType: "booking",
      targetId: bookingId,
      salonId: booking.salonId,
      amount,
      customerName: `${booking.customer.firstName} ${booking.customer.lastName ?? ""}`.trim(),
      customerMobile: `${booking.customer.countryCode}${booking.customer.phone}`,
      actor,
      input,
      idempotencyKey,
    });
  },

  async createForTarget(args: {
    targetType: "invoice" | "booking";
    targetId: string;
    salonId: string;
    amount: number;
    customerName: string;
    customerMobile: string;
    actor: Actor;
    input: RequestInput;
    idempotencyKey?: string;
  }) {
    const existing = await prisma.paymentRequest.findFirst({
      where: {
        ...(args.targetType === "invoice" ? { invoiceId: args.targetId } : { bookingId: args.targetId }),
        status: "ACTIVE",
        amount: new Prisma.Decimal(args.amount),
      },
      orderBy: { createdAt: "desc" },
    });
    if (existing) return { request: existing, payment: null };

    const account = await resolvePaymentAccount(args.salonId);
    const minor = rupeesToMinor(args.amount);
    const expiresAt = new Date(Date.now() + (args.input.expiresInMinutes ?? 30) * 60_000);
    const payment = await prisma.payment.create({
      data: {
        ...(args.targetType === "invoice" ? { invoiceId: args.targetId } : { bookingId: args.targetId }),
        amount: args.amount,
        amountMinor: BigInt(minor),
        currency: "INR",
        method: PaymentMethod.RAZORPAY,
        paymentMode: BillingPaymentMode.ONLINE,
        status: PaymentStatus.PENDING,
        gatewayProvider: "RAZORPAY",
        gatewayAccountScope: account.scope,
        gatewayConfigId: account.configId ?? null,
        gatewayStatus: "creating",
        channel: args.targetType === "invoice" ? "INVOICE" : "BOOKING",
        idempotencyKey: args.idempotencyKey ?? crypto.randomUUID(),
      },
    });

    const client = new Razorpay({ key_id: account.keyId, key_secret: account.keySecret });
    let gatewayEntityId: string;
    let shortUrl: string | undefined;
    let imageUrl: string | undefined;
    try {
      if (args.input.type === "PAYMENT_LINK") {
        const link = await client.paymentLink.create({
          amount: minor,
          currency: "INR",
          accept_partial: false,
          reference_id: payment.id,
          description: `${args.targetType === "invoice" ? "Invoice" : "Booking"} payment`,
          customer: { name: args.customerName, contact: args.customerMobile },
          expire_by: Math.floor(expiresAt.getTime() / 1000),
          notify: { sms: args.input.sendVia === "SMS", whatsapp: args.input.sendVia === "WHATSAPP", email: false },
          reminder_enable: true,
        });
        gatewayEntityId = link.id;
        shortUrl = link.short_url;
      } else {
        const qr = await (client as any).qrCodes.create({
          type: "upi_qr",
          name: args.customerName,
          usage: "single_use",
          fixed_amount: true,
          payment_amount: minor,
          close_by: Math.floor(expiresAt.getTime() / 1000),
        });
        gatewayEntityId = qr.id;
        imageUrl = qr.image_url;
      }
    } catch (error) {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.FAILED, gatewayStatus: "failed", failedAt: new Date(), errorCode: "ORDER_CREATE_FAILED" } });
      throw { status: 502, code: "ORDER_CREATE_FAILED", message: "Razorpay could not create the payment request." };
    }

    await prisma.payment.update({ where: { id: payment.id }, data: { paymentRequestId: gatewayEntityId } });
    const request = await prisma.paymentRequest.create({
      data: {
        type: args.input.type,
        ...(args.targetType === "invoice" ? { invoiceId: args.targetId } : { bookingId: args.targetId }),
        salonId: args.salonId,
        amount: new Prisma.Decimal(args.amount),
        gatewayEntityId,
        shortUrl,
        imageUrl,
        status: "ACTIVE",
        expiresAt,
        sentVia: args.input.sendVia ?? "NONE",
        createdById: args.actor.userId,
      },
    });
    return { request, payment: { id: payment.id, status: payment.status } };
  },

  async cancelInvoice(invoiceId: string, requestId: string, actor: Actor) {
    const invoice = await prisma.billingInvoice.findUnique({ where: { id: invoiceId }, select: { id: true, salonId: true } });
    if (!invoice) throw { status: 404, code: "INVOICE_NOT_FOUND", message: "Invoice not found." };
    await assertSalonScope(actor, invoice.salonId);
    const request = await prisma.paymentRequest.findFirst({ where: { id: requestId, invoiceId } });
    if (!request) throw { status: 404, code: "PAYMENT_REQUEST_NOT_FOUND", message: "Payment request not found." };
    await prisma.paymentRequest.update({ where: { id: request.id }, data: { status: "CANCELLED" } });
    await prisma.payment.updateMany({ where: { paymentRequestId: request.gatewayEntityId, status: PaymentStatus.PENDING }, data: { status: PaymentStatus.FAILED, gatewayStatus: "cancelled", failedAt: new Date(), errorCode: "CANCELLED_BY_STAFF" } });
    return request;
  },
};
