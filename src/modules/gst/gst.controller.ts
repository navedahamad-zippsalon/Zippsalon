import { NextFunction, Response } from "express";
import { AuthRequest } from "../../common/middleware/auth.middleware";
import { assertBookingAccess } from "../booking/booking.service";
import logger from "../../infrastructure/logger/logger";
import { gstService } from "./gst.service";

const actor = (req: AuthRequest) => {
  if (!req.user) throw { status: 401, code: "UNAUTHORIZED", message: "Unauthorized." };
  return { userId: req.user.userId, roles: req.user.roles };
};

export const gstController = {
  async getSalonGSTConfig(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const config = await gstService.getOrCreateGSTConfig(String(req.query.salonId), actor(req));
      res.json({ success: true, data: config });
    } catch (error) { next(error); }
  },

  async createSalonGSTConfig(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const config = await gstService.saveSalonGSTConfig(req.body.salonId, req.body, actor(req));
      res.status(201).json({ success: true, data: config });
    } catch (error) { next(error); }
  },

  async updateSalonGSTConfig(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const config = await gstService.saveSalonGSTConfig(String(req.query.salonId), req.body, actor(req));
      res.json({ success: true, data: config });
    } catch (error) { next(error); }
  },

  async toggleSalonGSTConfig(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const config = await gstService.toggleSalonGSTConfig(req.body.salonId, req.body.isEnabled, actor(req));
      res.json({ success: true, data: config });
    } catch (error) { next(error); }
  },

  async getGSTRates(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const rates = await gstService.listGSTRates(String(req.query.salonId), actor(req));
      res.json({ success: true, data: rates });
    } catch (error) { next(error); }
  },

  async createGSTRate(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const rate = await gstService.createGSTRate(req.body, actor(req));
      res.status(201).json({ success: true, data: rate });
    } catch (error) { next(error); }
  },

  async updateGSTRate(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const rate = await gstService.updateGSTRate(String(req.params.id), req.body, actor(req));
      res.json({ success: true, data: rate });
    } catch (error) { next(error); }
  },

  async deleteGSTRate(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const rate = await gstService.deactivateGSTRate(String(req.params.id), String(req.query.salonId), actor(req));
      res.json({ success: true, data: rate });
    } catch (error) { next(error); }
  },

  async calculateGST(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await gstService.calculateConfiguredGST(req.body, actor(req));
      res.json({ success: true, data: result });
    } catch (error) { next(error); }
  },

  /**
   * Get GST configuration for a salon
   */
  async getGSTConfig(req: AuthRequest, res: Response) {
    try {
      const salonId = req.params.salonId as string;
      if (!req.user) return res.status(401).json({ success: false, message: "Unauthorized" });
      const config = await gstService.getOrCreateGSTConfig(salonId, {
        userId: req.user.userId,
        roles: req.user.roles,
      });
      res.json({ success: true, data: config });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  },

  /**
   * Update GST configuration (Admin only)
   */
  async updateGSTConfig(req: AuthRequest, res: Response) {
    try {
      const salonId = req.params.salonId as string;
      if (!req.user) return res.status(401).json({ success: false, message: "Unauthorized" });
      const config = await gstService.updateGSTConfig(salonId, req.body, {
        userId: req.user.userId,
        roles: req.user.roles,
      });
      res.json({ success: true, data: config });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  },

  /**
   * Get booking with GST details
   */
  async getBookingWithGST(req: AuthRequest, res: Response) {
    try {
      const bookingId = req.params.bookingId as string;
      if (!req.user) return res.status(401).json({ success: false, message: "Unauthorized" });
      await assertBookingAccess(bookingId, req.user, "view");
      const booking = await gstService.getBookingWithGST(bookingId);
      res.json({ success: true, data: booking });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  },

  /**
   * Get printable GST invoice for booking
   */
  async getPrintInvoice(req: AuthRequest, res: Response) {
    try {
      const bookingId = req.params.bookingId as string;
      if (!req.user) return res.status(401).json({ success: false, message: "Unauthorized" });
      await assertBookingAccess(bookingId, req.user, "view");
      const invoice = await gstService.getBookingInvoice(bookingId);
      res.json({ success: true, data: invoice });
    } catch (error: any) {
      if (!error?.status || error.status >= 500) {
        logger.error("Booking invoice generation failed", { error, bookingId: req.params.bookingId });
      }
      res.status(error.status || 500).json({
        success: false,
        message: error.status && error.status < 500 ? error.message : "Invoice generation failed",
      });
    }
  },
};
