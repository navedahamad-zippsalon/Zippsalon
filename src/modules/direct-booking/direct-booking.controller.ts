import { Response } from "express";
import { AuthRequest } from "../../common/middleware/auth.middleware";
import { directBookingService } from "./direct-booking.service";

const sendError = (res: Response, error: any) => res.status(error?.status || 500).json({
  success: false,
  code: error?.code || "DIRECT_BOOKING_FAILED",
  message: error?.message || "Unable to complete direct booking.",
});

export const directBookingOwnerController = {
  async stats(req: AuthRequest, res: Response) {
    try { res.json({ success: true, data: await directBookingService.getAdminStats(req.user!) }); } catch (error) { sendError(res, error); }
  },
  async get(req: AuthRequest, res: Response) {
    try { res.json({ success: true, data: await directBookingService.getOwnerLink(req.user!, String(req.params.salonId)) }); } catch (error) { sendError(res, error); }
  },
  async upsert(req: AuthRequest, res: Response) {
    try { res.json({ success: true, data: await directBookingService.upsertOwnerLink(req.user!, String(req.params.salonId), req.body) }); } catch (error) { sendError(res, error); }
  },
  async regenerate(req: AuthRequest, res: Response) {
    try { res.json({ success: true, data: await directBookingService.regenerateOwnerLink(req.user!, String(req.params.linkId)) }); } catch (error) { sendError(res, error); }
  },
  async status(req: AuthRequest, res: Response) {
    try {
      const link = await directBookingService.setOwnerLinkStatus(req.user!, String(req.params.linkId), Boolean(req.body.isActive));
      res.json({ success: true, data: link });
    } catch (error) { sendError(res, error); }
  },
  async whatsapp(req: AuthRequest, res: Response) {
    try { res.json({ success: true, data: await directBookingService.whatsappShare(req.user!, String(req.params.linkId)) }); } catch (error) { sendError(res, error); }
  },
};

export const directBookingPublicController = {
  async details(req: any, res: Response) {
    try { res.json({ success: true, data: await directBookingService.getPublicBooking(req.params.slug) }); } catch (error) { sendError(res, error); }
  },
  async services(req: any, res: Response) {
    try { res.json({ success: true, data: await directBookingService.getPublicServices(req.params.slug, req.query.branchId ? String(req.query.branchId) : undefined) }); } catch (error) { sendError(res, error); }
  },
  async staff(req: any, res: Response) {
    try {
      const serviceIds = String(req.query.serviceIds ?? "").split(",").filter(Boolean);
      res.json({ success: true, data: await directBookingService.getPublicStaff(req.params.slug, req.query.branchId ? String(req.query.branchId) : undefined, serviceIds) });
    } catch (error) { sendError(res, error); }
  },
  async availability(req: any, res: Response) {
    try { res.json({ success: true, data: await directBookingService.getPublicAvailability(req.params.slug, req.query) }); } catch (error) { sendError(res, error); }
  },
  async checkCustomer(req: any, res: Response) {
    try { res.json({ success: true, data: await directBookingService.checkCustomer(req.params.slug ?? "", req.body) }); } catch (error) { sendError(res, error); }
  },
  async create(req: any, res: Response) {
    try { res.status(201).json({ success: true, data: await directBookingService.createGuestBooking(req.body, req.ip || "unknown") }); } catch (error) { sendError(res, error); }
  },
  async verifyPayment(req: any, res: Response) {
    try { res.json({ success: true, data: await directBookingService.verifyPublicPayment(req.body) }); } catch (error) { sendError(res, error); }
  },
};
