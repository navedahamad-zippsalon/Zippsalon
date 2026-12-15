import crypto from "crypto";
import Razorpay from "razorpay";
import { Prisma, PaymentMethod, BillingPaymentMode, PaymentStatus } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { getConfiguration, createClient, RazorpayScope, RazorpayMode } from "../payment-gateway/razorpay.service";
import { publishPaymentUpdated } from "../../infrastructure/realtime/slot-socket";
import { processReferralRewardsForCustomer } from "../customer/referral.service";

export type PaymentAccount = {
  scope: RazorpayScope;
  configId?: string;
  keyId: string;
  keySecret: string;
  webhookSecret?: string;
  environment: RazorpayMode;
  source: "database" | "environment";
};

export function rupeesToMinor(amount: number) {
  if (!Number.isFinite(amount)) throw { status: 400, code: "INVALID_PAYMENT_AMOUNT", message: "Payment amount must be numeric." };
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    throw { status: 400, code: "INVALID_PAYMENT_AMOUNT", message: "Payment amount must have at most two decimal places." };
  }
  const minor = Math.round(amount * 100);
  if (!Number.isSafeInteger(minor) || minor < 100) {
    throw { status: 400, code: "INVALID_PAYMENT_AMOUNT", message: "Payment amount must be at least ₹1.00." };
  }
  return minor;
}

export async function resolvePaymentAccount(salonId: string): Promise<PaymentAccount> {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { ownerId: true, parentId: true, parent: { select: { ownerId: true } } },
  });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  const ownerId = salon.parent?.ownerId ?? salon.ownerId;
  if (ownerId) {
    const vendorConfig = await getConfiguration("VENDOR", ownerId);
    if (vendorConfig?.enabled) {
      return {
        scope: "VENDOR",
        configId: (vendorConfig as any).id,
        keyId: vendorConfig.keyId,
        keySecret: vendorConfig.keySecret,
        webhookSecret: vendorConfig.webhookSecret,
        environment: vendorConfig.environment,
        source: vendorConfig.source,
      };
    }
  }
  const platform = await getConfiguration("PLATFORM");
  if (!platform?.enabled) throw { status: 503, code: "PAYMENT_GATEWAY_UNAVAILABLE", message: "Payment gateway is currently unavailable." };
  return {
    scope: "PLATFORM",
    configId: (platform as any).id,
    keyId: platform.keyId,
    keySecret: platform.keySecret,
    webhookSecret: platform.webhookSecret,
    environment: platform.environment,
    source: platform.source,
  };
}

async function storedAccount(paymentId: string) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      gatewayConfigId: true,
      gatewayAccountScope: true,
      gatewayOrderId: true,
      gatewayPaymentId: true,
      amountMinor: true,
      currency: true,
      status: true,
      amount: true,
    },
  });
  if (!payment) throw { status: 404, code: "PAYMENT_NOT_FOUND", message: "Payment not found." };
  if (payment.gatewayConfigId) {
    const config = await prisma.razorpayConfiguration.findUnique({ where: { id: payment.gatewayConfigId } });
    if (config?.enabled) {
      const { decrypt } = await import("../whatsapp/utils/encryption");
      return {
        payment,
        account: {
          scope: config.scope as RazorpayScope,
          configId: config.id,
          keyId: config.keyId,
          keySecret: decrypt(config.encryptedKeySecret),
          webhookSecret: config.encryptedWebhookSecret ? decrypt(config.encryptedWebhookSecret) : undefined,
          environment: config.environment as RazorpayMode,
          source: "database" as const,
        },
      };
    }
  }
  throw { status: 503, code: "PAYMENT_GATEWAY_UNAVAILABLE", message: "The Razorpay account for this payment is unavailable." };
}

export const paymentService = {
  resolvePaymentAccount,

  async fetchStatus(paymentId: string, _options: { refresh: boolean }) {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, status: true, gatewayStatus: true, amount: true, methodType: true, methodDetails: true, capturedAt: true, refundedAmount: true },
    });
    if (!payment) throw { status: 404, code: "PAYMENT_NOT_FOUND", message: "Payment not found." };
    return payment;
  },

  async createOrder(input: {
    paymentId: string;
    account: PaymentAccount;
    amountMinor: number;
    receipt: string;
    notes: Record<string, string>;
  }) {
    const payment = await prisma.payment.findUnique({ where: { id: input.paymentId } });
    if (!payment) throw { status: 404, code: "PAYMENT_NOT_FOUND", message: "Payment not found." };
    if (payment.gatewayOrderId && payment.status === PaymentStatus.PENDING) {
      return {
        payment,
        checkout: { keyId: input.account.keyId, orderId: payment.gatewayOrderId, amount: input.amountMinor, currency: "INR" },
      };
    }

    const client = new Razorpay({ key_id: input.account.keyId, key_secret: input.account.keySecret });
    let order: any;
    try {
      order = await client.orders.create({
        amount: input.amountMinor,
        currency: "INR",
        receipt: input.receipt.slice(0, 40),
        notes: input.notes,
      });
    } catch (error) {
      await prisma.payment.update({
        where: { id: input.paymentId },
        data: { status: PaymentStatus.FAILED, gatewayStatus: "failed", failedAt: new Date(), errorCode: "ORDER_CREATE_FAILED", errorDescription: "Razorpay could not create the payment order.", attemptCount: { increment: 1 } },
      });
      throw { status: 502, code: "ORDER_CREATE_FAILED", message: "Razorpay could not create the payment order." };
    }
    const updated = await prisma.payment.update({
      where: { id: input.paymentId },
      data: {
        gatewayOrderId: order.id,
        gatewayStatus: "created",
        transactionId: order.id,
        amountMinor: BigInt(input.amountMinor),
        amount: input.amountMinor / 100,
        currency: "INR",
        gatewayProvider: "RAZORPAY",
        gatewayAccountScope: input.account.scope,
        gatewayConfigId: input.account.configId ?? null,
      },
    });
    return { payment: updated, checkout: { keyId: input.account.keyId, orderId: order.id, amount: order.amount, currency: order.currency } };
  },

  async verifyCheckout(input: {
    paymentId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }) {
    const { payment, account } = await storedAccount(input.paymentId);
    if (payment.status === PaymentStatus.COMPLETED) {
      return { alreadyCompleted: true, paymentId: payment.id, status: "COMPLETED" };
    }
    if (!payment.gatewayOrderId || payment.gatewayOrderId !== input.razorpayOrderId) {
      throw { status: 400, code: "PAYMENT_VERIFICATION_FAILED", message: "The Razorpay order does not match this payment." };
    }
    const expected = crypto.createHmac("sha256", account.keySecret).update(`${payment.gatewayOrderId}|${input.razorpayPaymentId}`).digest("hex");
    const supplied = input.razorpaySignature.toLowerCase();
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) {
      throw { status: 400, code: "PAYMENT_VERIFICATION_FAILED", message: "Payment verification failed." };
    }
    const client = new Razorpay({ key_id: account.keyId, key_secret: account.keySecret });
    let gatewayPayment: any;
    try {
      gatewayPayment = await client.payments.fetch(input.razorpayPaymentId);
    } catch {
      throw { status: 502, code: "PAYMENT_GATEWAY_UNAVAILABLE", message: "Razorpay could not be reached for payment verification." };
    }
    if (gatewayPayment.order_id !== payment.gatewayOrderId) throw { status: 400, code: "PAYMENT_VERIFICATION_FAILED", message: "The gateway payment does not belong to this order." };
    if (gatewayPayment.amount !== Number(payment.amountMinor)) {
      throw { status: 409, code: "PAYMENT_AMOUNT_MISMATCH", message: "The gateway amount does not match the stored payment amount." };
    }
    if (gatewayPayment.currency !== payment.currency) throw { status: 409, code: "PAYMENT_AMOUNT_MISMATCH", message: "The gateway currency does not match this payment." };
    if (gatewayPayment.status === "captured") return this.completePayment(payment.id, gatewayPayment);
    if (gatewayPayment.status === "authorized") {
      try {
        await client.payments.capture(input.razorpayPaymentId, Number(payment.amountMinor), payment.currency);
        gatewayPayment = await client.payments.fetch(input.razorpayPaymentId);
        if (gatewayPayment.status === "captured") return this.completePayment(payment.id, gatewayPayment);
      } catch {
        await prisma.payment.update({ where: { id: payment.id }, data: { gatewayStatus: "authorized", gatewayPaymentId: input.razorpayPaymentId, authorizedAt: new Date() } });
      }
    }
    return { paymentId: payment.id, status: "PENDING", gatewayStatus: gatewayPayment.status };
  },

  async completePayment(paymentId: string, gatewayPayment: any) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Payment" WHERE "id" = ${paymentId} FOR UPDATE`);
      const current = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { booking: { select: { id: true, customerId: true, status: true, finalAmount: true } }, invoice: { select: { id: true, grandTotal: true } } },
      });
      if (!current) throw { status: 404, code: "PAYMENT_NOT_FOUND", message: "Payment not found." };
      if (current.status === PaymentStatus.COMPLETED) return current;

      const method = gatewayPayment.method as string | undefined;
      const methodType = method && ["upi", "card", "netbanking", "wallet", "emi", "paylater"].includes(method) ? method : null;
      const details = {
        vpa: typeof gatewayPayment.vpa === "string" ? gatewayPayment.vpa : undefined,
        cardNetwork: gatewayPayment.card?.network,
        cardLast4: gatewayPayment.card?.last4,
        bank: gatewayPayment.bank,
        wallet: gatewayPayment.wallet,
      };
      const fee = gatewayPayment.fee !== undefined ? new Prisma.Decimal(Number(gatewayPayment.fee) / 100) : null;
      const tax = gatewayPayment.tax !== undefined ? new Prisma.Decimal(Number(gatewayPayment.tax) / 100) : null;
      const updated = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: PaymentStatus.COMPLETED,
          gatewayPaymentId: gatewayPayment.id,
          gatewayStatus: "captured",
          transactionId: gatewayPayment.id,
          methodType,
          methodDetails: details,
          gatewayFee: fee,
          gatewayTax: tax,
          capturedAt: new Date(),
          completedAt: new Date(),
          failureReason: null,
        },
      });
      if (current.booking) {
        const completed = await tx.payment.aggregate({
          where: { bookingId: current.booking.id, status: PaymentStatus.COMPLETED },
          _sum: { amount: true },
        });
        const totalPaid = Number(completed._sum.amount ?? 0);
        if (current.booking.status === "DONE" && totalPaid >= Number(current.booking.finalAmount)) {
          await processReferralRewardsForCustomer(
            tx,
            current.booking.customerId,
            "BOOKING_COMPLETED_PAID",
            Number(current.booking.finalAmount),
            totalPaid,
          );
        }
        await tx.booking.update({
          where: { id: current.booking.id },
          data: {
            totalPaid,
            status: totalPaid >= current.booking.finalAmount ? "CONFIRMED" : "PENDING",
          },
        });
      }
      if (current.invoice) {
        await tx.billingInvoice.update({
          where: { id: current.invoice.id },
          data: { amountPaid: { increment: updated.amount }, balanceDue: { decrement: updated.amount } },
        });
      }
      publishPaymentUpdated({
        paymentId,
        bookingId: current.bookingId,
        invoiceId: current.invoiceId,
        status: "COMPLETED",
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },

  async refund(input: { paymentId: string; amount?: number; reason: string; speed?: "normal" | "optimum"; idempotencyKey: string }) {
    const { payment, account } = await storedAccount(input.paymentId);
    if (payment.status !== PaymentStatus.COMPLETED) throw { status: 409, code: "PAYMENT_NOT_REFUNDABLE", message: "Only a captured payment can be refunded." };
    const refunded = await prisma.payment.findUnique({ where: { id: input.paymentId }, include: { refunds: { select: { amount: true, status: true } } } });
    const reserved = refunded?.refunds.filter((row) => row.status !== "FAILED").reduce((sum, row) => sum + Number(row.amount), 0) ?? 0;
    const amount = input.amount ?? Number(payment.amountMinor ?? 0) / 100 - reserved;
    const minor = rupeesToMinor(amount);
    if (minor + Math.round(reserved * 100) > Number(payment.amountMinor ?? rupeesToMinor(payment.amount))) {
      throw { status: 400, code: "REFUND_EXCEEDS_CAPTURED", message: "Refund amount exceeds the captured balance." };
    }
    const client = new Razorpay({ key_id: account.keyId, key_secret: account.keySecret });
    try {
      if (!payment.gatewayPaymentId) throw { status: 409, code: "REFUND_REQUIRES_RECONCILIATION", message: "The gateway payment id is not available yet." };
      const gatewayRefund = await client.payments.refund(payment.gatewayPaymentId, {
        amount: minor,
        speed: input.speed ?? "normal",
        notes: { reason: input.reason, idempotencyKey: input.idempotencyKey },
      });
      return gatewayRefund;
    } catch {
      throw { status: 502, code: "PAYMENT_GATEWAY_UNAVAILABLE", message: "Razorpay could not process the refund." };
    }
  },
};
