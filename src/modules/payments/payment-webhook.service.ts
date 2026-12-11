import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { paymentService } from "./payment.service";

function verifySignature(rawBody: Buffer, signature: string | undefined, secret: string) {
  if (!signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const supplied = signature.toLowerCase();
  return supplied.length === expected.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(supplied));
}

export const paymentWebhookService = {
  verifySignature,

  async process(input: {
    configId?: string;
    webhookSecret: string;
    rawBody: Buffer;
    signature?: string;
    eventId?: string;
  }) {
    if (!verifySignature(input.rawBody, input.signature, input.webhookSecret)) {
      throw { status: 401, code: "INVALID_RAZORPAY_SIGNATURE", message: "Invalid webhook signature." };
    }
    let payload: any;
    try {
      payload = JSON.parse(input.rawBody.toString("utf8"));
    } catch {
      throw { status: 400, code: "INVALID_WEBHOOK_PAYLOAD", message: "Webhook payload is invalid." };
    }
    const eventId = input.eventId ?? payload.id;
    const eventType = payload.event;
    if (!eventId || !eventType) throw { status: 400, code: "INVALID_WEBHOOK_PAYLOAD", message: "Webhook event ID and type are required." };

    const paymentEntity = payload.payload?.payment?.entity;
    const orderEntity = payload.payload?.order?.entity;
    const refundEntity = payload.payload?.refund?.entity;
    const paymentId = paymentEntity?.id;
    const orderId = paymentEntity?.order_id ?? orderEntity?.id;
    const refundId = refundEntity?.id;
    const entityId = paymentId ?? orderId ?? refundId ?? null;

    const duplicate = await prisma.paymentGatewayEvent.findUnique({ where: { eventId } });
    if (duplicate) return { duplicate: true, eventId };

    if (eventType === "payment.captured" || eventType === "order.paid") {
      const gatewayOrderId = orderId ?? paymentEntity?.order_id;
      const payment = gatewayOrderId
        ? await prisma.payment.findUnique({ where: { gatewayOrderId } })
        : paymentId ? await prisma.payment.findUnique({ where: { gatewayPaymentId: paymentId } }) : null;
      const amount = eventType === "order.paid" ? (orderEntity?.amount_paid ?? paymentEntity?.amount) : paymentEntity?.amount;
      if (payment && amount !== undefined && Number(payment.amountMinor ?? 0) !== Number(amount)) {
        throw { status: 409, code: "PAYMENT_AMOUNT_MISMATCH", message: "The webhook amount does not match the stored payment." };
      }
    }

    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${eventId}))`);
      const existing = await tx.paymentGatewayEvent.findUnique({ where: { eventId } });
      if (existing) return { duplicate: true, eventId };

      const event = await tx.paymentGatewayEvent.create({
        data: {
          eventId,
          configId: input.configId,
          eventType,
          entityType: paymentId ? "payment" : refundId ? "refund" : "order",
          entityId,
          paymentId: null,
          refundId: null,
          payload,
          status: "RECEIVED",
        },
      });

      try {
        if (eventType === "payment.authorized") {
          if (orderId) await tx.payment.updateMany({
            where: { gatewayOrderId: orderId },
            data: { gatewayStatus: "authorized", gatewayPaymentId: paymentId, authorizedAt: new Date() },
          });
        } else if (eventType === "payment.captured" || eventType === "order.paid") {
          const gatewayOrderId = orderId ?? paymentEntity?.order_id;
          const payment = gatewayOrderId
            ? await tx.payment.findUnique({ where: { gatewayOrderId } })
            : paymentId ? await tx.payment.findUnique({ where: { gatewayPaymentId: paymentId } }) : null;
          if (!payment) throw { status: 404, code: "PAYMENT_NOT_FOUND", message: "Gateway payment was not linked to a payment record." };
          const amount = eventType === "order.paid" ? (orderEntity?.amount_paid ?? paymentEntity?.amount) : paymentEntity?.amount;
          if (amount !== undefined && Number(payment.amountMinor ?? 0) !== Number(amount)) {
            throw { status: 409, code: "PAYMENT_AMOUNT_MISMATCH", message: "The webhook amount does not match the stored payment." };
          }
          await tx.paymentGatewayEvent.update({ where: { id: event.id }, data: { paymentId: payment.id } });
          await paymentService.completePayment(payment.id, paymentEntity ?? orderEntity);
        } else if (eventType === "payment.failed") {
          if (orderId) await tx.payment.updateMany({
            where: { gatewayOrderId: orderId, status: { not: "COMPLETED" } },
            data: {
              gatewayStatus: "failed",
              gatewayPaymentId: paymentId,
              failedAt: new Date(),
              errorCode: paymentEntity?.error_code,
              errorDescription: paymentEntity?.error_description,
              attemptCount: { increment: 1 },
            },
          });
        } else if (eventType === "refund.processed") {
          const refund = await tx.paymentRefund.findFirst({
            where: { OR: [{ gatewayRefundId: refundId }, { paymentId: refundEntity?.payment_id }].filter(Boolean) as any },
          });
          if (!refund) throw { status: 500, code: "REFUND_REQUIRES_RECONCILIATION", message: "Refund arrived before it could be reconciled." };
          await tx.paymentRefund.update({
            where: { id: refund.id },
            data: { status: "PROCESSED", gatewayStatus: "processed", gatewayRefundId: refundId, processedAt: new Date() },
          });
          await tx.payment.update({
            where: { id: refund.paymentId },
            data: { refundedAmount: { increment: refund.amount }, gatewayStatus: "refunded" },
          });
        } else if (eventType === "refund.failed") {
          if (refundId) await tx.paymentRefund.updateMany({
            where: { gatewayRefundId: refundId },
            data: { status: "FAILED", gatewayStatus: "failed", failureReason: refundEntity?.error_description ?? "Refund failed" },
          });
        }

        await tx.paymentGatewayEvent.update({
          where: { id: event.id },
          data: { status: "PROCESSED", processedAt: new Date(), error: null },
        });
        return { processed: true, eventId };
      } catch (error) {
        await tx.paymentGatewayEvent.update({
          where: { id: event.id },
          data: { status: "FAILED", error: error instanceof Error ? error.message : "Webhook processing failed" },
        });
        throw error;
      }
    });
  },
};
