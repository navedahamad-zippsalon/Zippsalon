import { Router, Response, NextFunction } from "express";
import { z } from "zod";
import { authenticate, AuthRequest } from "../../common/middleware/auth.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { paymentRequestService } from "./payment-request.service";

const router = Router();

const invoiceParams = z.object({ id: z.string().uuid() });
const bookingParams = z.object({ id: z.string().uuid() });
const requestParams = z.object({ id: z.string().uuid(), requestId: z.string().uuid() });
const createSchema = z.object({
  type: z.enum(["PAYMENT_LINK", "UPI_QR"]),
  amount: z.number().finite().min(1).optional(),
  sendVia: z.enum(["WHATSAPP", "SMS", "NONE"]).optional().default("NONE"),
  expiresInMinutes: z.number().int().min(15).max(1440).optional().default(30),
});

/**
 * @swagger
 * /api/v1/billing/invoices/{id}/payment-requests:
 *   get:
 *     summary: List invoice payment requests
 *     tags: [Payments]
 *     security: [{ bearerAuth: [] }]
 *   post:
 *     summary: Create an invoice payment link or UPI QR
 *     tags: [Payments]
 *     security: [{ bearerAuth: [] }]
 */
router.get("/billing/invoices/:id/payment-requests", authenticate, validate({ params: invoiceParams }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { res.json({ success: true, data: await paymentRequestService.listInvoice(String(req.params.id), req.user!) }); } catch (error) { next(error); }
});
router.post("/billing/invoices/:id/payment-requests", authenticate, validate({ params: invoiceParams, body: createSchema }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { res.json({ success: true, data: await paymentRequestService.createInvoice(String(req.params.id), req.user!, createSchema.parse(req.body), req.header("idempotency-key") ?? undefined) }); } catch (error) { next(error); }
});
router.post("/billing/invoices/:id/payment-requests/:requestId/cancel", authenticate, validate({ params: requestParams }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { res.json({ success: true, data: await paymentRequestService.cancelInvoice(String(req.params.id), String(req.params.requestId), req.user!) }); } catch (error) { next(error); }
});

router.get("/bookings/:id/payment-requests", authenticate, validate({ params: bookingParams }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { res.json({ success: true, data: await paymentRequestService.listBooking(String(req.params.id), req.user!) }); } catch (error) { next(error); }
});
router.post("/bookings/:id/payment-requests", authenticate, validate({ params: bookingParams, body: createSchema }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { res.json({ success: true, data: await paymentRequestService.createBooking(String(req.params.id), req.user!, createSchema.parse(req.body), req.header("idempotency-key") ?? undefined) }); } catch (error) { next(error); }
});

router.get("/payments/:paymentId/status", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { res.json({ success: true, data: await paymentRequestService.status(String(req.params.paymentId), req.user!, req.query.refresh === "true") }); } catch (error) { next(error); }
});

export default router;
