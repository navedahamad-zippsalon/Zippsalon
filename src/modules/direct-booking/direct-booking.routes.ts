import { NextFunction, Request, Response, Router } from "express";
import redis, { redisReady } from "../../infrastructure/redis/redis";
import { authenticate, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { checkModuleAccess } from "../subscription/module-access.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { uuidParam } from "../../validators/common";
import { directBookingOwnerController, directBookingPublicController } from "./direct-booking.controller";
import {
  directBookingAvailabilitySchema,
  directBookingCheckCustomerSchema,
  directBookingCreateSchema,
  directBookingLinkSchema,
  directBookingVerifyPaymentSchema,
} from "./direct-booking.validation";

const publicMemory = new Map<string, { count: number; expiresAt: number }>();

export const directBookingPublicRateLimiter = async (req: Request, res: Response, next: NextFunction) => {
  const key = `rate_limit:direct_booking:${req.ip}:${req.originalUrl.split("?")[0]}`;
  try {
    let count: number;
    if (redisReady()) {
      count = await redis.incr(key);
      if (count === 1) await redis.expire(key, 60);
    } else {
      const now = Date.now();
      const existing = publicMemory.get(key);
      if (!existing || existing.expiresAt <= now) {
        publicMemory.set(key, { count: 1, expiresAt: now + 60000 });
        count = 1;
      } else {
        existing.count += 1;
        publicMemory.set(key, existing);
        count = existing.count;
      }
    }
    if (count > 60) return res.status(429).json({ success: false, code: "PUBLIC_BOOKING_RATE_LIMITED", message: "Too many booking requests. Please try again shortly." });
    next();
  } catch (_error) {
    next();
  }
};

export const directBookingPublicRouter = Router();
directBookingPublicRouter.use(directBookingPublicRateLimiter);

/**
 * @swagger
 * /api/v1/public/booking/{slug}:
 *   get:
 *     summary: Get public direct-booking salon details
 *     tags: [Direct Booking]
 *     responses:
 *       200: { description: Public salon, branches, services context and payment options }
 *       404: { description: Booking link inactive or not found }
 */
directBookingPublicRouter.get("/:slug", directBookingPublicController.details);
directBookingPublicRouter.get("/:slug/services", directBookingPublicController.services);
directBookingPublicRouter.get("/:slug/staff", directBookingPublicController.staff);
directBookingPublicRouter.get("/:slug/availability", validate({ query: directBookingAvailabilitySchema }), directBookingPublicController.availability);
directBookingPublicRouter.post("/check-customer", validate({ body: directBookingCheckCustomerSchema }), directBookingPublicController.checkCustomer);
directBookingPublicRouter.post("/create", validate({ body: directBookingCreateSchema }), directBookingPublicController.create);
directBookingPublicRouter.post("/verify-payment", validate({ body: directBookingVerifyPaymentSchema }), directBookingPublicController.verifyPayment);

export const directBookingOwnerRouter = Router();
directBookingOwnerRouter.use(authenticate, checkModuleAccess("booking_management"));
directBookingOwnerRouter.get("/admin/stats", authorizeRoles("VENDOR", "ADMIN", "SUPER_ADMIN"), requirePermissionOrRoles("bookings.view", "ADMIN", "SUPER_ADMIN", "VENDOR"), directBookingOwnerController.stats);
directBookingOwnerRouter.get("/:salonId", authorizeRoles("VENDOR", "ADMIN", "SUPER_ADMIN"), requirePermissionOrRoles("bookings.view", "ADMIN", "SUPER_ADMIN", "VENDOR"), validate({ params: uuidParam("salonId") }), directBookingOwnerController.get);
directBookingOwnerRouter.put("/:salonId", authorizeRoles("VENDOR", "ADMIN", "SUPER_ADMIN"), requirePermissionOrRoles("bookings.create", "ADMIN", "SUPER_ADMIN", "VENDOR"), validate({ params: uuidParam("salonId"), body: directBookingLinkSchema }), directBookingOwnerController.upsert);
directBookingOwnerRouter.post("/:linkId/regenerate", authorizeRoles("VENDOR", "ADMIN", "SUPER_ADMIN"), requirePermissionOrRoles("bookings.edit", "ADMIN", "SUPER_ADMIN", "VENDOR"), validate({ params: uuidParam("linkId") }), directBookingOwnerController.regenerate);
directBookingOwnerRouter.patch("/:linkId/status", authorizeRoles("VENDOR", "ADMIN", "SUPER_ADMIN"), requirePermissionOrRoles("bookings.edit", "ADMIN", "SUPER_ADMIN", "VENDOR"), validate({ params: uuidParam("linkId") }), directBookingOwnerController.status);
directBookingOwnerRouter.get("/:linkId/whatsapp", authorizeRoles("VENDOR", "ADMIN", "SUPER_ADMIN"), requirePermissionOrRoles("bookings.view", "ADMIN", "SUPER_ADMIN", "VENDOR"), validate({ params: uuidParam("linkId") }), directBookingOwnerController.whatsapp);
