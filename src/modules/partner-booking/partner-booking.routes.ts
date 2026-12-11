import { Router, Response, NextFunction } from "express";
import { z } from "zod";
import { authenticate, AuthRequest } from "../../common/middleware/auth.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { prisma } from "../../infrastructure/database/prisma";
import { getStaffAvailabilitySlotsService } from "../staff/staff-live.service";
import { getLocalDateTimeParts } from "../salon/branch-working-hours";

const router = Router();
const uuidList = z.string().trim().min(1).transform((value) => [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))]);
const optionsSchema = z.object({
  salonId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  serviceIds: uuidList,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
const slotsSchema = z.object({
  staffId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  serviceIds: uuidList,
});

router.use(authenticate);

/**
 * @swagger
 * /api/v1/partner/booking/staff-options:
 *   get:
 *     summary: List staff eligible for all selected services
 *     tags: [Partner App]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: serviceIds, required: true, schema: { type: string } }
 *       - { in: query, name: date, required: true, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Eligible staff and live availability labels }
 *       400: { description: Invalid staff options }
 *       401: { description: Authentication required }
 *       403: { description: Partner salon scope denied }
 */
router.get("/staff-options", validate({ query: optionsSchema }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const query = optionsSchema.parse(req.query);
    const locationIds = query.branchId ? [query.branchId] : await prisma.salon.findMany({
      where: { OR: [{ id: query.salonId }, { parentId: query.salonId }] },
      select: { id: true },
    }).then((rows) => rows.map((row) => row.id));
    const staff = await prisma.salonStaff.findMany({
      where: { salonId: { in: locationIds }, isActive: true, staffProfile: { serviceAssignments: { some: { serviceId: { in: query.serviceIds } } } } },
      select: {
        id: true,
        availabilityStatus: true,
        user: { select: { firstName: true, lastName: true } },
        staffProfile: { select: { serviceAssignments: { select: { serviceId: true } } } },
      },
      orderBy: { createdAt: "asc" },
    });
    const eligible = staff.filter((member) =>
      query.serviceIds.every((serviceId) =>
        member.staffProfile?.serviceAssignments.some((assignment) => assignment.serviceId === serviceId)),
    );
    const data = eligible.map((member) => ({
      staffId: member.id,
      name: `${member.user.firstName} ${member.user.lastName ?? ""}`.trim(),
      avatarUrl: null,
      bookable: member.availabilityStatus === "ACTIVE",
      label: member.availabilityStatus === "ACTIVE"
        ? "AVAILABLE"
        : member.availabilityStatus === "INACTIVE"
          ? "INACTIVE"
          : "CLOCKED_OUT",
    }));
    res.json({ success: true, message: "Eligible staff loaded.", messageKey: "partner.booking.staff_options_loaded", data: { eligibleCount: data.filter((item) => item.bookable).length, staff: data } });
  } catch (error) { next(error); }
});

/**
 * @swagger
 * /api/v1/partner/booking/slots:
 *   get:
 *     summary: Generate partner booking slots for a staff member
 *     tags: [Partner App]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: staffId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: date, required: true, schema: { type: string, format: date } }
 *       - { in: query, name: serviceIds, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Duration and generated slot states }
 *       400: { description: Invalid slot request }
 *       401: { description: Authentication required }
 *       409: { description: Staff is unavailable or leave/week-off }
 */
router.get("/slots", validate({ query: slotsSchema }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const query = slotsSchema.parse(req.query);
    const services = await prisma.service.findMany({
      where: { id: { in: query.serviceIds }, isActive: true },
      select: { id: true, baseDuration: true },
    });
    if (services.length !== query.serviceIds.length) {
      throw { status: 400, code: "INVALID_BOOKING_SERVICES", message: "One or more selected services are invalid." };
    }
    const durationMinutes = services.reduce((sum, service) => sum + (service.baseDuration ?? 30), 0);
    const schedule = await getStaffAvailabilitySlotsService(
      { userId: req.user!.userId, roles: req.user!.roles },
      { staffId: query.staffId, date: query.date },
    );
    const slots = schedule.slots.map((slot: any) => ({
      time: slot.startTime,
      state: slot.slotStatus === "OPEN" ? "FREE"
        : slot.slotStatus === "BLOCKED" ? "BLOCKED"
          : slot.slotStatus === "PAST" ? "PAST"
            : slot.slotStatus === "IN_SERVICE" || slot.slotStatus === "BOOKED" ? "BOOKED"
              : "BLOCKED",
    }));
    const counts = {
      free: slots.filter((slot) => slot.state === "FREE").length,
      booked: slots.filter((slot) => slot.state === "BOOKED").length,
      blocked: slots.filter((slot) => slot.state === "BLOCKED").length,
    };
    res.json({ success: true, message: "Partner booking slots loaded.", messageKey: "partner.booking.slots_loaded", data: { durationMinutes, slots, counts } });
  } catch (error) { next(error); }
});

export default router;
