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
const postsModule = requireFeature("posts");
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
 *       200: { description: Attendance session, shift, availability and today's schedule }
 *       400: { description: Invalid branch identifier }
 *       401: { description: Authentication required }
 *       403: { description: Staff role required }
 *       409: { description: No assigned shift, duplicate check-in, or attendance already closed }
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
 *       200: { description: Attendance with calculated working duration and OFFLINE availability }
 *       400: { description: Invalid branch identifier }
 *       401: { description: Authentication required }
 *       403: { description: Staff role required }
 *       409: { description: No active attendance, service in progress, or remaining bookings }
 * /api/v1/staff/availability:
 *   get:
 *     summary: Get the authenticated or authorized staff member's live availability
 *     tags: [Staff Availability]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: staffId, schema: { type: string, format: uuid }, description: Vendor/admin target only }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Availability status, attendance and status history }
 *       400: { description: Invalid availability query }
 *       401: { description: Authentication required }
 *       403: { description: Staff, vendor or admin authorization required }
 *       404: { description: Staff membership not found }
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
 *             properties: { status: { type: string, enum: [ACTIVE, INACTIVE, BUSY, OFFLINE] } }
 *     responses:
 *       200: { description: Updated availability and history }
 *       400: { description: Invalid availability status }
 *       401: { description: Authentication required }
 *       403: { description: Unauthorized staff scope }
 *       409: { description: Conflicting active service or checkout requirement }
 * /api/v1/staff/schedule:
 *   get:
 *     summary: Get a staff shift and live appointment/open-slot timeline
 *     tags: [Staff Schedule]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: date, schema: { type: string, format: date } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate, schema: { type: string, format: date } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: staffId, schema: { type: string, format: uuid }, description: Vendor/admin target only }
 *     responses:
 *       200: { description: Shift, live availability, actual booking totals, earnings and slots }
 *       400: { description: Invalid date or date range }
 *       401: { description: Authentication required }
 *       403: { description: Unauthorized staff, vendor or branch scope }
 * /api/v1/staff/availability/slots:
 *   get:
 *     summary: Generate staff open slots from the configured shift, breaks, bookings and slot overrides
 *     tags: [Staff Slot Management]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: date, required: true, schema: { type: string, format: date } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: staffId, schema: { type: string, format: uuid }, description: Vendor/admin target only }
 *     responses:
 *       200: { description: Booking timeline and currently bookable open slots }
 *       400: { description: Invalid or missing date }
 *       401: { description: Authentication required }
 *       403: { description: Unauthorized staff scope }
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
 *     responses:
 *       200: { description: Updated open-slot state }
 *       400: { description: Invalid slot ID or request body }
 *       401: { description: Authentication required }
 *       403: { description: Staff does not own the slot and has no management permission }
 *       409: { description: Slot is booked, past, outside shift, or changed after checkout }
 * /api/v1/staff/bookings/{bookingId}/start-service:
 *   post:
 *     summary: Start an assigned confirmed booking after staff check-in
 *     tags: [Staff Service Management]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: bookingId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Booking marked CHECKED_IN and staff marked BUSY }
 *       401: { description: Authentication required }
 *       403: { description: Booking is assigned to another staff member }
 *       404: { description: Booking not found }
 *       409: { description: Staff is not checked in or booking cannot be started }
 * /api/v1/staff/bookings/{bookingId}/complete-service:
 *   post:
 *     summary: Complete an in-service booking and synchronize existing inventory and commission workflows
 *     tags: [Staff Service Management]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: bookingId, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { notes: { type: string, maxLength: 1000 } } }
 *     responses:
 *       200: { description: Booking marked DONE, completion notes saved, and live occupancy released }
 *       400: { description: Invalid completion notes }
 *       401: { description: Authentication required }
 *       403: { description: Booking is assigned to another staff member }
 *       404: { description: Booking not found }
 *       409: { description: Booking is not IN_SERVICE }
 * /api/v1/staff/dashboard:
 *   get:
 *     summary: Get live staff dashboard, attendance, active service and remaining slots
 *     tags: [Staff]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Current staff profile, shift, attendance, availability, service and eligible slots }
 *       401: { description: Authentication required }
 *       403: { description: Staff role required }
 *       404: { description: Staff membership not found }
 */
router.post("/attendance/check-in", staffSelfRole, validate({ body: staffAttendanceSessionSchema }), checkIn);
router.post("/attendance/check-out", staffSelfRole, validate({ body: staffAttendanceSessionSchema }), checkOut);
router.get("/availability", staffLiveRoles, validate({ query: staffLiveQuerySchema }), getAvailability);
router.put("/availability", staffLiveRoles, validate({ query: staffLiveQuerySchema, body: staffAvailabilityUpdateSchema }), updateAvailability);
router.get("/schedule", staffLiveRoles, validate({ query: staffScheduleQuerySchema }), getStaffScheduleView);
router.get("/availability/slots", staffLiveRoles, validate({ query: staffScheduleQuerySchema }), getAvailabilitySlots);
router.patch("/availability/slots/:slotId", staffLiveRoles, validate({ params: staffSlotParamsSchema, body: staffSlotUpdateSchema }), updateAvailabilitySlot);
router.get("/dashboard", staffSelfRole, validate({ query: staffDashboardQuerySchema }), getStaffLiveDashboard);
router.post("/bookings/:bookingId/start-service", bookingModule, staffSelfRole, validate({ params: uuidParam("bookingId") }), startAssignedService);
router.post("/bookings/:bookingId/complete-service", bookingModule, staffSelfRole, validate({ params: uuidParam("bookingId"), body: staffServiceCompletionSchema }), completeAssignedService);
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
router.get("/me/posts", getMyPosts);
router.post("/me/posts", postsModule, createMyPost);
router.put("/me/posts/:id", postsModule, updateMyPost);
router.delete("/me/posts/:id", postsModule, deleteMyPost);
router.patch("/me/posts/:id/archive", postsModule, archiveMyPost);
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
router.patch("/me/notifications/:id/read", markMyNotificationRead);
router.patch("/me/notifications/read-all", markAllMyNotificationsRead);

export default router;
