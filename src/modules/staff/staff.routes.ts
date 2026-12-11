import { Router } from "express";
import multer from "multer";
import { authenticate, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requirePermissionOrRoles, requireAnyPermissionOrRoles } from "../../common/middleware/permission.middleware";
import { 
    addStaff, 
    getAllStaff, 
    getStaffFilterOptions,
    getStaffById,
    deleteStaff,
    exportAdminStaff,
    markAttendance, 
    getMyAttendance, 
    updateStaff, 
    getSalonAttendance,
    getMyProfile,
    getMyDashboard,
    getMyAppointments,
    getMyAppointmentDetails,
    getMyEarnings,
    getMyCommissions,
    getMySchedule,
    checkIn,
    checkOut,
    getAvailability,
    updateAvailability,
    getStaffScheduleView,
    getAvailabilitySlots,
    updateAvailabilitySlot,
    getStaffLiveDashboard,
    startAssignedService,
    completeAssignedService,
    getMyReviews,
    getMyPosts,
    createMyPost,
    updateMyPost,
    deleteMyPost,
    archiveMyPost,
    getMyStories,
    createMyStory,
    updateMyStory,
    deleteMyStory,
    getMyNotifications,
    getManagedStaffBankDetails,
    createManagedStaffBankDetails,
    updateManagedStaffBankDetails,
    getStaffSalary,
    saveStaffSalary,
    getStaffCommission,
    saveStaffCommission,
    getStaffCommissionHistory,
    getStaffCommissionSummary,
    getStaffSchedule,
    saveStaffSchedule,
    getStaffDocuments,
    uploadStaffDocument,
    downloadStaffDocument,
    deleteStaffDocument,
    getStaffBookings,
    getStaffAttendanceRecords,
    getStaffPerformance,
    getStaffProfileCompletion,
    updateStaffStatus,
    getMyBankDetails,
    updateMyBankDetails,
    deleteMyBankDetails,
    generateMyBankDetailsQr,
    getMySupportFaqs,
    getMySupportTickets,
    createMySupportTicket,
    getMySupportTicket,
    markMyNotificationRead,
    markAllMyNotificationsRead
} from "./staff.controller";
import { APP_CONSTANTS } from "../../common/constants/app.constants";
import { validate } from "../../common/middleware/validate.middleware";
import {
    addStaffSchema,
    updateStaffSchema,
    markAttendanceSchema,
    staffAttendanceQuerySchema,
    staffListQuerySchema,
    staffCommissionSchema,
    staffSalarySchema,
    staffScheduleSchema,
    staffStatusSchema,
    staffAttendanceSessionSchema,
    staffAvailabilityUpdateSchema,
    staffLiveQuerySchema,
    staffDashboardQuerySchema,
    staffScheduleQuerySchema,
    staffSlotParamsSchema,
    staffSlotUpdateSchema,
    staffServiceCompletionSchema,
} from "../../validators/staff";
import { uuidParam } from "../../validators/common";
import { staffBankDetailsSchema } from "../../validators/staff-bank-details";
import { adminBooleanStatusListQuerySchema } from "../../validators/admin";
import { checkModuleAccess } from "../subscription/module-access.middleware";
import { requireFeature } from "../subscription/entitlement.middleware";

const router = Router();
const staffModule = checkModuleAccess("staff_management");
const bookingModule = checkModuleAccess("booking_management");
const bookingOperation = checkModuleAccess("booking_management", "bookings.edit");
const postsModule = requireFeature("posts");
const staffPostPermissions = {
    view: requirePermissionOrRoles("feed.posts.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF),
    create: requirePermissionOrRoles("feed.posts.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF),
    update: requirePermissionOrRoles("feed.posts.update_own", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF),
    delete: requirePermissionOrRoles("feed.posts.delete_own", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF),
};
const storyUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 },
});
const staffDocumentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});
const staffStoryPermissions = {
    view: requirePermissionOrRoles("feed.stories.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF),
    create: requirePermissionOrRoles("feed.stories.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF),
    update: requirePermissionOrRoles("feed.stories.update_own", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF),
    delete: requirePermissionOrRoles("feed.stories.delete_own", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF),
};
const staffLiveRoles = authorizeRoles(APP_CONSTANTS.ROLES.STAFF, APP_CONSTANTS.ROLES.VENDOR, APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN");
const staffSelfRole = authorizeRoles(APP_CONSTANTS.ROLES.STAFF);

/**
 * @swagger
 * tags:
 *   name: Staff
 *   description: Staff and Attendance management
 */

router.use(authenticate);

/**
 * @swagger
 * /api/v1/staff:
 *   post:
 *     summary: Add a new staff member to a salon
 *     tags: [Staff]
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Get all staff members (scoped by permission)
 *     tags: [Staff]
 */
router.post("/", staffModule, requirePermissionOrRoles("staff.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ body: addStaffSchema }), addStaff);
router.get("/", staffModule, requirePermissionOrRoles("staff.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ query: staffListQuerySchema }), getAllStaff);
router.get("/filter-options", staffModule, requirePermissionOrRoles("staff.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), getStaffFilterOptions);
router.get("/attendance", staffModule, requirePermissionOrRoles("attendance.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ query: staffAttendanceQuerySchema }), getSalonAttendance);

/**
 * @swagger
 * /api/v1/staff/attendance/check-in:
 *   post:
 *     summary: Check in the authenticated staff member for today's assigned shift
 *     tags: [Staff Attendance]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { branchId: { type: string, format: uuid } } }
 *     responses:
 *       201:
 *         description: Check-in recorded with the assigned shift, availability, and today's schedule
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffAttendanceCheckInResponse' }
 *       400:
 *         description: Invalid request body or branch identifier
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: The authenticated user must have the staff role and own the selected branch membership
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Authenticated user has no staff membership in the selected branch
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: No shift is assigned, an active session already exists, or today's attendance was already checked out
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 * /api/v1/staff/attendance/check-out:
 *   post:
 *     summary: Check out after resolving active and upcoming appointments
 *     tags: [Staff Attendance]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { branchId: { type: string, format: uuid } } }
 *     responses:
 *       200:
 *         description: Check-out recorded with total working duration and OFFLINE availability
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffAttendanceCheckOutResponse' }
 *       400:
 *         description: Invalid request body or branch identifier
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: The authenticated user must have the staff role and own the selected branch membership
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Authenticated user has no staff membership in the selected branch
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: No active attendance exists, a service is in progress, or today's bookings remain unresolved
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 * /api/v1/staff/availability:
 *   get:
 *     summary: Get live staff availability, attendance, shift, current service, and open slots
 *     tags: [Staff Availability]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: staffId, schema: { type: string, format: uuid }, description: Vendor/admin target only }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Current availability, today's attendance, and recent state changes
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffAvailabilityResponse' }
 *       400:
 *         description: Invalid staff or branch query parameter
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: The requested staff membership is outside the caller's authorized scope
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Staff membership was not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *   put:
 *     summary: Change staff booking availability without changing attendance or existing bookings
 *     tags: [Staff Availability]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: staffId, schema: { type: string, format: uuid }, description: Vendor/admin target only }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties: { status: { type: string, enum: [ACTIVE, INACTIVE, BUSY, OFFLINE], example: ACTIVE } }
 *           example: { status: ACTIVE }
 *     responses:
 *       200:
 *         description: Updated availability, attendance, and status history
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffAvailabilityResponse' }
 *       400:
 *         description: Invalid status or query parameter
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: The requested staff membership is outside the caller's authorized scope
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Staff membership was not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: The requested state conflicts with an active service, attendance session, or employment status
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 * /api/v1/staff/schedule:
 *   get:
 *     summary: Get a staff shift and live appointment/open-slot timeline
 *     tags: [Staff Schedule]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: date, schema: { type: string, format: date }, description: Single schedule date in YYYY-MM-DD format }
 *       - { in: query, name: startDate, schema: { type: string, format: date }, description: First date of an inclusive range; requires endDate }
 *       - { in: query, name: endDate, schema: { type: string, format: date }, description: Last date of an inclusive range; requires startDate }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid }, description: Select one of the staff member's authorized branch memberships }
 *       - { in: query, name: staffId, schema: { type: string, format: uuid }, description: Target staff member; vendor/admin authorization required }
 *     responses:
 *       200:
 *         description: Shift, availability, booking totals, earnings, and timeline slots for the requested date range
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffScheduleResponse' }
 *       400:
 *         description: Invalid date, incomplete range, or range exceeds 31 days
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: The requested staff or branch is outside the caller's authorized scope
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Staff membership was not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 * /api/v1/staff/availability/slots:
 *   get:
 *     summary: Generate staff open slots from shifts, branch hours, breaks, confirmed bookings and slot overrides
 *     description: Pending bookings block only the assigned staff member until the configured expiry; confirmed and in-progress appointments remain blocked for their service duration. Completion or cancellation releases the reservation; inactive staff, leave, check-out, and closed salon or branch hours produce no open slots.
 *     tags: [Staff Slot Management]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: date, required: true, schema: { type: string, format: date } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid }, description: Select an authorized branch membership }
 *       - { in: query, name: staffId, schema: { type: string, format: uuid }, description: Target staff member; vendor/admin authorization required }
 *     responses:
 *       200:
 *         description: Timeline and open slots for the selected staff member and date
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffAvailabilitySlotsResponse' }
 *       400:
 *         description: Date is missing or invalid
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: The requested staff or branch is outside the caller's authorized scope
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Staff membership was not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 * /api/v1/staff/availability/slots/{slotId}:
 *   patch:
 *     summary: Enable or disable a generated open slot without changing existing bookings
 *     tags: [Staff Slot Management]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: slotId, required: true, schema: { type: string } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [isEnabled]
 *             properties: { isEnabled: { type: boolean }, reason: { type: string, maxLength: 500 } }
 *           example: { isEnabled: false, reason: "Staff unavailable" }
 *     responses:
 *       200:
 *         description: Updated generated slot state
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffSlotUpdateResponse' }
 *       400:
 *         description: Invalid generated slot ID or request body
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: The caller does not own the slot and lacks authorized management access
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: Slot is booked or past, outside working hours, or the shift has been checked out
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Staff membership or slot target was not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 * /api/v1/staff/bookings/{bookingId}/start-service:
 *   post:
 *     summary: Start an assigned confirmed booking after staff check-in
 *     description: Requires the vendor's Booking Management entitlement and the staff member's bookings.edit permission. Staff menu visibility does not grant or revoke this operational permission.
 *     tags: [Staff Service Management]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: bookingId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Assigned booking is now in service and staff availability is BUSY
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffServiceActionResponse' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Booking is not assigned to the authenticated staff member
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       400:
 *         description: Invalid booking ID
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       404:
 *         description: Booking was not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: Staff is not checked in or booking cannot be started in its current state
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 * /api/v1/staff/bookings/{bookingId}/complete-service:
 *   post:
 *     summary: Complete an in-service booking and synchronize existing inventory and commission workflows
 *     description: Requires the vendor's Booking Management entitlement and the staff member's bookings.edit permission, then verifies the assigned staff membership and current booking state.
 *     tags: [Staff Service Management]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: bookingId, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { notes: { type: string, maxLength: 1000 } } }
 *           example: { notes: "Service completed successfully" }
 *     responses:
 *       200:
 *         description: Booking is completed, remains in history, and its active schedule occupancy is released
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffServiceActionResponse' }
 *       400:
 *         description: Completion notes are invalid
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Booking is not assigned to the authenticated staff member
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Booking was not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       409:
 *         description: Booking is not in service
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 * /api/v1/staff/dashboard:
 *   get:
 *     summary: Get live staff dashboard, attendance, active service and remaining slots
 *     tags: [Staff Dashboard]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Current staff profile, shift, attendance, availability, active service, and remaining slots
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/StaffDashboardResponse' }
 *       400:
 *         description: Invalid branch identifier
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ValidationError' }
 *       401:
 *         description: Authentication is required
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       403:
 *         description: Staff role or selected branch membership is unauthorized
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       404:
 *         description: Staff membership was not found
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
router.post("/attendance/check-in", staffSelfRole, validate({ body: staffAttendanceSessionSchema }), checkIn);
router.post("/attendance/check-out", staffSelfRole, validate({ body: staffAttendanceSessionSchema }), checkOut);
router.get("/availability", staffLiveRoles, validate({ query: staffLiveQuerySchema }), getAvailability);
router.put("/availability", staffLiveRoles, validate({ query: staffLiveQuerySchema, body: staffAvailabilityUpdateSchema }), updateAvailability);
/**
 * @swagger
 * /api/v1/staff/me/availability:
 *   patch:
 *     summary: Toggle the authenticated staff member's availability
 *     tags: [Partner App]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status: { type: string, enum: [ACTIVE, INACTIVE] }
 *     responses:
 *       200: { description: Availability updated successfully }
 *       400: { description: Invalid availability status }
 *       401: { description: Authentication required }
 *       409: { description: Clock-in is required or a service is in progress }
 */
router.patch("/me/availability", staffSelfRole, validate({ body: staffAvailabilityUpdateSchema }), updateAvailability);
router.get("/schedule", staffLiveRoles, validate({ query: staffScheduleQuerySchema }), getStaffScheduleView);
router.get("/availability/slots", staffLiveRoles, validate({ query: staffScheduleQuerySchema }), getAvailabilitySlots);
router.patch("/availability/slots/:slotId", staffLiveRoles, validate({ params: staffSlotParamsSchema, body: staffSlotUpdateSchema }), updateAvailabilitySlot);
router.get("/dashboard", staffSelfRole, validate({ query: staffDashboardQuerySchema }), getStaffLiveDashboard);
router.post("/bookings/:bookingId/start-service", bookingOperation, staffSelfRole, validate({ params: uuidParam("bookingId") }), startAssignedService);
router.post("/bookings/:bookingId/complete-service", bookingOperation, staffSelfRole, validate({ params: uuidParam("bookingId"), body: staffServiceCompletionSchema }), completeAssignedService);
/**
 * @swagger
 * /api/v1/staff/me/appointments/{bookingId}:
 *   get:
 *     summary: Get an appointment assigned to the authenticated staff member
 *     description: Returns only bookings assigned to an active SalonStaff record belonging to the caller. This self-service route does not require bookings.view.
 *     tags: [Staff]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: bookingId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Appointment details for the authenticated staff member
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: object
 *                   properties:
 *                     id: { type: string, format: uuid }
 *                     customer:
 *                       type: object
 *                       properties:
 *                         name: { type: string }
 *                         phoneMasked: { type: string, nullable: true }
 *                         completedVisits: { type: integer }
 *                     services: { type: array, items: { type: object } }
 *                     date: { type: string, format: date }
 *                     start: { type: string }
 *                     end: { type: string }
 *                     durationMinutes: { type: integer }
 *                     amount: { type: number }
 *                     myCommission: { type: number }
 *                     paymentMethod: { type: string, nullable: true }
 *                     source: { type: string }
 *                     status: { type: string }
 *                     actions:
 *                       type: object
 *                       properties:
 *                         canStart: { type: boolean }
 *                         canComplete: { type: boolean }
 *       404:
 *         description: Appointment is not assigned to an active staff record belonging to the caller
 */
router.get("/me/appointments/:bookingId", validate({ params: uuidParam("bookingId") }), getMyAppointmentDetails);
/**
 * @swagger
 * /api/v1/staff/{id}:
 *   get:
 *     summary: Get a staff member with its assigned Salon and Branch
 *     tags: [Staff]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses: { 200: { description: Staff details including assigned branchId and branch } }
 */
router.get("/:id", staffModule, requirePermissionOrRoles("staff.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffById);
/** @swagger
 * /api/v1/staff/admin/export:
 *   get:
 *     summary: Export filtered staff as CSV
 *     tags: [Staff]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: country, schema: { type: string } }
 *       - { in: query, name: state, schema: { type: string } }
 *       - { in: query, name: city, schema: { type: string } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [ACTIVE, INACTIVE] } }
 *     responses: { 200: { description: UTF-8 CSV export, content: { text/csv: {} } } }
 */
router.get("/admin/export", authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ query: adminBooleanStatusListQuerySchema }), exportAdminStaff);

/**
 * @swagger
 * /api/v1/staff/{id}:
 *   patch:
 *     summary: Update staff member details/status
 *     tags: [Staff]
 */
router.patch("/:id", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: updateStaffSchema }), updateStaff);
router.put("/:id", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: updateStaffSchema }), updateStaff);
router.patch("/:id/status", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: staffStatusSchema }), updateStaffStatus);
router.delete("/:id", staffModule, requirePermissionOrRoles("staff.delete", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), deleteStaff);

router.get("/commission/summary", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), getStaffCommissionSummary);
router.get("/:id/bank-details", staffModule, requirePermissionOrRoles("staff_bank_details.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getManagedStaffBankDetails);
router.post("/:id/bank-details", staffModule, requirePermissionOrRoles("staff_bank_details.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: staffBankDetailsSchema }), createManagedStaffBankDetails);
router.put("/:id/bank-details", staffModule, requireAnyPermissionOrRoles(["staff_bank_details.update", "staff_bank_details.create"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: staffBankDetailsSchema }), updateManagedStaffBankDetails);
router.get("/:id/salary", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffSalary);
router.put("/:id/salary", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: staffSalarySchema }), saveStaffSalary);
router.get("/:id/commission", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffCommission);
router.post("/:id/commission", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: staffCommissionSchema }), saveStaffCommission);
router.put("/:id/commission", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: staffCommissionSchema }), saveStaffCommission);
router.get("/:id/commission-history", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffCommissionHistory);
router.get("/:id/schedule", staffModule, requirePermissionOrRoles("staff.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffSchedule);
router.post("/:id/schedule", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: staffScheduleSchema }), saveStaffSchedule);
router.put("/:id/schedule", staffModule, requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: staffScheduleSchema }), saveStaffSchedule);
router.post("/:id/documents", requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), staffDocumentUpload.single("file"), uploadStaffDocument);
router.get("/:id/documents", requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffDocuments);
router.get("/:id/documents/:documentId/download", requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id").merge(uuidParam("documentId")) }), downloadStaffDocument);
router.delete("/:id/documents/:documentId", requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id").merge(uuidParam("documentId")) }), deleteStaffDocument);
router.get("/:id/bookings", staffModule, bookingModule, requirePermissionOrRoles("staff.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffBookings);
router.get("/:id/attendance", staffModule, requirePermissionOrRoles("attendance.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffAttendanceRecords);
router.get("/:id/performance", staffModule, requirePermissionOrRoles("staff.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffPerformance);
router.get("/:id/profile-completion", staffModule, requirePermissionOrRoles("staff.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getStaffProfileCompletion);

/**
 * @swagger
 * /api/v1/staff/attendance:
 *   post:
 *     summary: Mark attendance for a staff member
 *     tags: [Staff]
 *   get:
 *     summary: Get attendance for a salon
 *     tags: [Staff]
 */
router.post("/attendance", staffModule, requirePermissionOrRoles("attendance.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ body: markAttendanceSchema }), markAttendance);

/**
 * @swagger
 * /api/v1/staff/me/attendance:
 *   get:
 *     summary: Get my own attendance records (for staff members)
 *     tags: [Staff]
 */
router.get("/me/attendance", staffModule, getMyAttendance);
router.get("/me/profile", getMyProfile);
router.get("/me/dashboard", getMyDashboard);
router.get("/me/appointments", getMyAppointments);
router.get("/me/earnings", getMyEarnings);
router.get("/me/commissions", getMyCommissions);
router.get("/me/schedule", getMySchedule);
router.get("/me/reviews", getMyReviews);
router.get("/me/posts", postsModule, staffPostPermissions.view, getMyPosts);
router.post("/me/posts", postsModule, staffPostPermissions.create, createMyPost);
router.put("/me/posts/:id", postsModule, staffPostPermissions.update, updateMyPost);
router.delete("/me/posts/:id", postsModule, staffPostPermissions.delete, deleteMyPost);
router.patch("/me/posts/:id/archive", postsModule, staffPostPermissions.update, archiveMyPost);
router.get("/me/stories", staffStoryPermissions.view, getMyStories);
router.post("/me/stories", postsModule, staffStoryPermissions.create, storyUpload.single("media"), createMyStory);
router.put("/me/stories/:id", postsModule, staffStoryPermissions.update, storyUpload.single("media"), updateMyStory);
router.delete("/me/stories/:id", postsModule, staffStoryPermissions.delete, deleteMyStory);
router.get("/me/notifications", getMyNotifications);
const bankDetailsView = requirePermissionOrRoles("staff_bank_details.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF);
const bankDetailsWrite = requireAnyPermissionOrRoles(["staff_bank_details.create", "staff_bank_details.update"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF);
const bankDetailsDelete = requirePermissionOrRoles("staff_bank_details.delete", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF);
const bankDetailsQr = requirePermissionOrRoles("staff_bank_details.qr", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.STAFF);
router.get("/me/bank-details", bankDetailsView, getMyBankDetails);
router.put("/me/bank-details", bankDetailsWrite, validate({ body: staffBankDetailsSchema }), updateMyBankDetails);
router.delete("/me/bank-details", bankDetailsDelete, deleteMyBankDetails);
router.post("/me/bank-details/qr", bankDetailsQr, generateMyBankDetailsQr);
router.get("/me/support/faqs", getMySupportFaqs);
router.get("/me/support/tickets", getMySupportTickets);
router.post("/me/support/tickets", createMySupportTicket);
/**
 * @swagger
 * /api/v1/staff/me/support/tickets/{id}:
 *   get:
 *     summary: Get a support ticket owned by the authenticated staff member
 *     tags: [Partner App]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Support ticket details }
 *       401: { description: Authentication required }
 *       404: { description: Support ticket not found }
 */
router.get("/me/support/tickets/:id", validate({ params: uuidParam("id") }), getMySupportTicket);
router.patch("/me/notifications/:id/read", markMyNotificationRead);
router.patch("/me/notifications/read-all", markAllMyNotificationsRead);

export default router;
