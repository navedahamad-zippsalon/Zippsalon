import { Request, Response, NextFunction } from "express";
import { addStaffSchema, markAttendanceSchema, updateStaffSchema } from "../../validators/staff";
import { 
    addStaffService, 
    getAllStaffService, 
    getStaffFilterOptionsService,
    getAdminStaffService,
    getStaffByIdService,
    markAttendanceService, 
    getMyAttendanceService,
    updateStaffService, 
    deleteStaffService,
    getSalonAttendanceService,
    getMyProfileService,
    getMyDashboardService,
    getMyAppointmentsService,
    getMyAppointmentDetailsService,
    getMyEarningsService,
    getMyCommissionsService,
    getMyScheduleService,
    getMyReviewsService,
    getMyPostsService,
    createMyPostService,
    updateMyPostService,
    deleteMyPostService,
    archiveMyPostService,
    getMyStoriesService,
    createMyStoryService,
    updateMyStoryService,
    deleteMyStoryService,
    getMyNotificationsService,
    getStaffBankDetailsService,
    saveManagedStaffBankDetailsService,
    getStaffSalaryService,
    saveStaffSalaryService,
    getStaffCommissionService,
    saveStaffCommissionService,
    getStaffCommissionHistoryService,
    getStaffCommissionSummaryService,
    getStaffScheduleService,
    saveStaffScheduleService,
    createStaffDocumentService,
    getStaffDocumentsService,
    getStaffDocumentFileService,
    deleteStaffDocumentService,
    getStaffBookingsService,
    getStaffAttendanceRecordsService,
    getStaffPerformanceService,
    getStaffProfileCompletionService,
    updateStaffEmploymentStatusService,
    type StaffDocumentUpload,
    getMyBankDetailsService,
    updateMyBankDetailsService,
    deleteMyBankDetailsService,
    generateMyBankDetailsQrService,
    getMySupportFaqsService,
    getMySupportTicketsService,
    createMySupportTicketService,
    getMySupportTicketService,
    markMyNotificationReadService,
    markAllMyNotificationsReadService
} from "./staff.service";
import {
    checkInStaffService,
    checkOutStaffService,
    getStaffAvailabilityService,
    getStaffAvailabilitySlotsService,
    getStaffLiveDashboardService,
    getStaffScheduleViewService,
    setStaffAvailabilityService,
    updateStaffSlotService,
} from "./staff-live.service";
import { AuthRequest } from "../../common/middleware/auth.middleware";
import { bookingService } from "../booking/booking.service";
import { sendCsv } from "../../common/utils/csv.util";
import {
    staffAttendanceQuerySchema,
    staffCommissionSchema,
    staffDocumentMetadataSchema,
    staffSalarySchema,
    staffScheduleSchema,
    staffStatusSchema,
    staffAttendanceSessionSchema,
    staffAvailabilityUpdateSchema,
    staffScheduleQuerySchema,
    staffLiveQuerySchema,
    staffDashboardQuerySchema,
    staffSlotParamsSchema,
    staffServiceCompletionSchema,
    staffSlotUpdateSchema,
} from "../../validators/staff";

export const addStaff = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const data = addStaffSchema.parse(req.body);
        const staff = await addStaffService(req.user!.userId, data, req.user!.roles);
        res.status(201).json({ 
            success: true,
            message: "Staff added successfully", 
            data: staff 
        });
    } catch (err) {
        next(err);
    }
};

export const updateStaff = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const data = updateStaffSchema.parse(req.body);
        const staff = await updateStaffService(id as string, req.user!.userId, data, req.user!.roles);
        res.status(200).json({ 
            success: true,
            message: "Staff updated successfully", 
            data: staff 
        });
    } catch (err) {
        next(err);
    }
};

export const deleteStaff = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        await deleteStaffService(req.params.id as string, req.user!.userId, req.user!.roles);
        res.status(200).json({ success: true, message: "Staff deactivated successfully" });
    } catch (err) {
        next(err);
    }
};

export const getAllStaff = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const staff = await getAllStaffService(req.user!.userId, req.user!.roles, req.query);
        res.status(200).json({
            success: true,
            message: "Staff fetched successfully",
            data: staff.items,
            pagination: staff.pagination,
        });
    } catch (err) {
        next(err);
    }
};

export const getStaffFilterOptions = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const options = await getStaffFilterOptionsService(req.user!.userId, req.user!.roles);
        res.status(200).json({ success: true, data: options });
    } catch (err) {
        next(err);
    }
};

export const getStaffById = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const staff = await getStaffByIdService(req.params.id as string, req.user!.userId, req.user!.roles);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, message: "Staff fetched successfully", data: staff });
    } catch (err) {
        next(err);
    }
};

export const exportAdminStaff = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const result = await getAdminStaffService(req.query, true);
        return sendCsv(res, `staff_filtered_${new Date().toISOString().slice(0, 10)}.csv`, ['ID', 'First Name', 'Last Name', 'Email', 'Phone', 'Salon', 'City', 'State', 'Country', 'Status'], result.items.map((item: any) => [item.id, item.user.firstName, item.user.lastName, item.user.email, item.user.phone, item.salon.name, item.salon.address?.city, item.salon.address?.state, item.salon.address?.country, item.isActive ? 'ACTIVE' : 'INACTIVE']));
    } catch (err) { next(err); }
};

export const markAttendance = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const data = markAttendanceSchema.parse(req.body);
        const adminId = req.user!.userId;
        const attendance = await markAttendanceService(data.staffId, data.date, data.status, adminId, req.user!.roles);
        res.status(200).json({ 
            success: true,
            message: "Attendance marked successfully", 
            data: attendance 
        });
    } catch (err) {
        next(err);
    }
};

export const getSalonAttendance = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const filters = staffAttendanceQuerySchema.parse(req.query);
        const result = await getSalonAttendanceService(filters, req.user!.userId, req.user!.roles);
        res.status(200).json({
            success: true,
            message: "Salon attendance fetched successfully",
            data: result.attendances,
            pagination: result.pagination,
        });
    } catch (err) {
        next(err);
    }
};

export const getMyAttendance = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const attendances = await getMyAttendanceService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "Attendance records fetched successfully",
            data: attendances
        });
    } catch (err) {
        next(err);
    }
};

export const getMyProfile = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const profile = await getMyProfileService(req.user!.userId);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({
            success: true,
            message: "Staff profile fetched successfully",
            data: profile
        });
    } catch (err) {
        next(err);
    }
};

export const getMyDashboard = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const dashboard = await getMyDashboardService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "Staff dashboard data fetched successfully",
            data: dashboard
        });
    } catch (err) {
        next(err);
    }
};

export const getMyAppointments = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const appointments = await getMyAppointmentsService(req.user!.userId, req.query);
        res.status(200).json({
            success: true,
            message: "Staff appointments fetched successfully",
            data: appointments
        });
    } catch (err) {
        next(err);
    }
};

export const getMyAppointmentDetails = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const appointment = await getMyAppointmentDetailsService(req.user!.userId, String(req.params.bookingId));
        res.status(200).json({
            success: true,
            message: "Staff appointment fetched successfully",
            data: appointment,
        });
    } catch (err) {
        next(err);
    }
};

export const getMyEarnings = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const earnings = await getMyEarningsService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "Staff earnings fetched successfully",
            data: earnings
        });
    } catch (err) {
        next(err);
    }
};

export const getMyCommissions = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const commissions = await getMyCommissionsService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "Staff commission history fetched successfully",
            data: commissions
        });
    } catch (err) {
        next(err);
    }
};

export const getMySchedule = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const schedule = await getMyScheduleService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "Staff schedule fetched successfully",
            data: schedule
        });
    } catch (err) {
        next(err);
    }
};

export const getMyReviews = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const reviews = await getMyReviewsService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "Staff reviews fetched successfully",
            data: reviews
        });
    } catch (err) {
        next(err);
    }
};

export const getMyPosts = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const result = await getMyPostsService(req.user!.userId, req.query);
        res.status(200).json({
            success: true,
            message: "Staff posts fetched successfully",
            data: result
        });
    } catch (err) {
        next(err);
    }
};

export const createMyPost = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const post = await createMyPostService(req.user!.userId, req.body);
        res.status(201).json({
            success: true,
            message: "Staff post created successfully",
            data: post
        });
    } catch (err) {
        next(err);
    }
};

export const updateMyPost = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const post = await updateMyPostService(req.user!.userId, String(req.params.id), req.body);
        res.status(200).json({
            success: true,
            message: "Staff post updated successfully",
            data: post
        });
    } catch (err) {
        next(err);
    }
};

export const deleteMyPost = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const post = await deleteMyPostService(req.user!.userId, String(req.params.id));
        res.status(200).json({
            success: true,
            message: "Staff post deleted successfully",
            data: post
        });
    } catch (err) {
        next(err);
    }
};

export const archiveMyPost = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const post = await archiveMyPostService(req.user!.userId, String(req.params.id));
        res.status(200).json({
            success: true,
            message: "Staff post archived successfully",
            data: post
        });
    } catch (err) {
        next(err);
    }
};

export const getMyStories = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const result = await getMyStoriesService(req.user!.userId, req.query);
        res.status(200).json({
            success: true,
            message: "Staff stories fetched successfully",
            data: result
        });
    } catch (err) {
        next(err);
    }
};

export const createMyStory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const story = await createMyStoryService(req.user!.userId, req.body, req.file);
        res.status(201).json({
            success: true,
            message: "Staff story created successfully",
            data: story
        });
    } catch (err) {
        next(err);
    }
};

export const updateMyStory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const story = await updateMyStoryService(req.user!.userId, String(req.params.id), req.body, req.file);
        res.status(200).json({
            success: true,
            message: "Staff story updated successfully",
            data: story
        });
    } catch (err) {
        next(err);
    }
};

export const deleteMyStory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const story = await deleteMyStoryService(req.user!.userId, String(req.params.id));
        res.status(200).json({
            success: true,
            message: "Staff story deleted successfully",
            data: story
        });
    } catch (err) {
        next(err);
    }
};

export const getMyNotifications = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const notifications = await getMyNotificationsService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "Staff notifications fetched successfully",
            data: notifications
        });
    } catch (err) {
        next(err);
    }
};

export const getMyBankDetails = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const bankDetails = await getMyBankDetailsService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "Staff bank details fetched successfully",
            data: bankDetails
        });
    } catch (err) {
        next(err);
    }
};

export const updateMyBankDetails = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const bankDetails = await updateMyBankDetailsService(req.user!.userId, req.body);
        res.status(200).json({
            success: true,
            message: "Staff bank details updated successfully",
            data: bankDetails
        });
    } catch (err) {
        next(err);
    }
};

export const deleteMyBankDetails = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        await deleteMyBankDetailsService(req.user!.userId);
        res.status(200).json({ success: true, message: "Bank details deleted successfully" });
    } catch (err) {
        next(err);
    }
};

export const generateMyBankDetailsQr = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const qr = await generateMyBankDetailsQrService(req.user!.userId);
        res.status(200).json({ success: true, data: qr });
    } catch (err) {
        next(err);
    }
};

export const getMySupportFaqs = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const faqs = await getMySupportFaqsService();
        res.status(200).json({
            success: true,
            message: "Staff support FAQs fetched successfully",
            data: faqs
        });
    } catch (err) {
        next(err);
    }
};

export const getMySupportTickets = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const tickets = await getMySupportTicketsService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "Staff support tickets fetched successfully",
            data: tickets
        });
    } catch (err) {
        next(err);
    }
};

export const createMySupportTicket = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const ticket = await createMySupportTicketService(req.user!.userId, req.body);
        res.status(201).json({
            success: true,
            message: "Support ticket created successfully",
            data: ticket
        });
    } catch (err) {
        next(err);
    }
};

export const getMySupportTicket = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const ticket = await getMySupportTicketService(req.user!.userId, String(req.params.id));
        res.status(200).json({
            success: true,
            message: "Support ticket fetched successfully",
            data: ticket,
        });
    } catch (err) {
        next(err);
    }
};

export const markMyNotificationRead = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const notificationId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const notification = await markMyNotificationReadService(req.user!.userId, notificationId);
        res.status(200).json({
            success: true,
            message: "Notification marked as read",
            data: notification
        });
    } catch (err) {
        next(err);
    }
};

export const markAllMyNotificationsRead = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const notifications = await markAllMyNotificationsReadService(req.user!.userId);
        res.status(200).json({
            success: true,
            message: "All notifications marked as read",
            data: notifications
        });
    } catch (err) {
        next(err);
    }
};

const staffActor = (req: AuthRequest) => ({
    userId: req.user!.userId,
    roles: req.user!.roles,
});

export const getManagedStaffBankDetails = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffBankDetailsService(req.params.id as string, actor.userId, actor.roles);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const createManagedStaffBankDetails = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await saveManagedStaffBankDetailsService(req.params.id as string, actor.userId, actor.roles, req.body);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(201).json({ success: true, message: "Bank details saved successfully", data });
    } catch (error) {
        next(error);
    }
};

export const updateManagedStaffBankDetails = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await saveManagedStaffBankDetailsService(req.params.id as string, actor.userId, actor.roles, req.body);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, message: "Bank details updated successfully", data });
    } catch (error) {
        next(error);
    }
};

export const getStaffSalary = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffSalaryService(req.params.id as string, actor.userId, actor.roles);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const saveStaffSalary = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const payload = staffSalarySchema.parse(req.body);
        const data = await saveStaffSalaryService(req.params.id as string, actor.userId, actor.roles, payload);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, message: "Salary details saved successfully", data });
    } catch (error) {
        next(error);
    }
};

export const getStaffCommission = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffCommissionService(req.params.id as string, actor.userId, actor.roles);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const saveStaffCommission = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const payload = staffCommissionSchema.parse(req.body);
        const data = await saveStaffCommissionService(req.params.id as string, actor.userId, actor.roles, payload);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, message: "Commission configuration saved successfully", data });
    } catch (error) {
        next(error);
    }
};

export const getStaffCommissionHistory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffCommissionHistoryService(req.params.id as string, actor.userId, actor.roles, req.query);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, ...data });
    } catch (error) {
        next(error);
    }
};

export const getStaffCommissionSummary = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffCommissionSummaryService(actor.userId, actor.roles);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const getStaffSchedule = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffScheduleService(req.params.id as string, actor.userId, actor.roles);
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const saveStaffSchedule = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const payload = staffScheduleSchema.parse(req.body);
        const data = await saveStaffScheduleService(req.params.id as string, actor.userId, actor.roles, payload);
        res.status(200).json({ success: true, message: "Working schedule saved successfully", data });
    } catch (error) {
        next(error);
    }
};

export const getStaffDocuments = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffDocumentsService(req.params.id as string, actor.userId, actor.roles);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const uploadStaffDocument = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        if (!req.file) throw { status: 400, code: "STAFF_DOCUMENT_REQUIRED", message: "A document file is required." };
        const actor = staffActor(req);
        const metadata = staffDocumentMetadataSchema.parse(req.body);
        const file: StaffDocumentUpload = {
            buffer: req.file.buffer,
            originalname: req.file.originalname,
            mimetype: req.file.mimetype,
            size: req.file.size,
        };
        const data = await createStaffDocumentService(req.params.id as string, actor.userId, actor.roles, metadata, file);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(201).json({ success: true, message: "Staff document uploaded successfully", data });
    } catch (error) {
        next(error);
    }
};

export const downloadStaffDocument = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const document = await getStaffDocumentFileService(
            req.params.id as string,
            req.params.documentId as string,
            actor.userId,
            actor.roles,
        );
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.type(document.mimeType);
        res.download(document.filePath, document.fileName, (error) => {
            if (error) next(error);
        });
    } catch (error) {
        next(error);
    }
};

export const deleteStaffDocument = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        await deleteStaffDocumentService(req.params.id as string, req.params.documentId as string, actor.userId, actor.roles);
        res.status(200).json({ success: true, message: "Staff document deleted successfully" });
    } catch (error) {
        next(error);
    }
};

export const getStaffBookings = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffBookingsService(req.params.id as string, actor.userId, actor.roles, req.query);
        res.status(200).json({ success: true, ...data });
    } catch (error) {
        next(error);
    }
};

export const getStaffAttendanceRecords = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffAttendanceRecordsService(req.params.id as string, actor.userId, actor.roles, req.query);
        res.status(200).json({ success: true, ...data });
    } catch (error) {
        next(error);
    }
};

export const getStaffPerformance = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffPerformanceService(req.params.id as string, actor.userId, actor.roles);
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const getStaffProfileCompletion = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const data = await getStaffProfileCompletionService(req.params.id as string, actor.userId, actor.roles);
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const updateStaffStatus = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const actor = staffActor(req);
        const { status } = staffStatusSchema.parse(req.body);
        const data = await updateStaffEmploymentStatusService(req.params.id as string, actor.userId, actor.roles, status);
        res.status(200).json({ success: true, message: "Staff status updated successfully", data });
    } catch (error) {
        next(error);
    }
};

export const checkIn = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { branchId, latitude, longitude, accuracyMeters } = staffAttendanceSessionSchema.parse(req.body ?? {});
        const data = await checkInStaffService(staffActor(req), branchId, { latitude, longitude, accuracyMeters });
        res.status(201).json({ success: true, message: "Successfully checked in", data });
    } catch (error) {
        next(error);
    }
};

export const checkOut = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { branchId } = staffAttendanceSessionSchema.parse(req.body ?? {});
        const data = await checkOutStaffService(staffActor(req), branchId);
        res.status(200).json({ success: true, message: "Successfully checked out", data });
    } catch (error) {
        next(error);
    }
};

export const getAvailability = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const query = staffLiveQuerySchema.parse(req.query);
        const data = await getStaffAvailabilityService(staffActor(req), query);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const updateAvailability = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const query = staffLiveQuerySchema.parse(req.query);
        const { status } = staffAvailabilityUpdateSchema.parse(req.body);
        const data = await setStaffAvailabilityService(staffActor(req), status, query);
        res.status(200).json({ success: true, message: "Staff availability updated successfully", data });
    } catch (error) {
        next(error);
    }
};

export const getStaffScheduleView = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const query = staffScheduleQuerySchema.parse(req.query);
        const data = await getStaffScheduleViewService(staffActor(req), query);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const getAvailabilitySlots = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const query = staffScheduleQuerySchema.parse(req.query);
        const data = await getStaffAvailabilitySlotsService(staffActor(req), query);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const updateAvailabilitySlot = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const params = staffSlotParamsSchema.parse(req.params);
        const input = staffSlotUpdateSchema.parse(req.body);
        const data = await updateStaffSlotService(staffActor(req), params.slotId, input);
        res.status(200).json({ success: true, message: "Open slot updated successfully", data });
    } catch (error) {
        next(error);
    }
};

export const getStaffLiveDashboard = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { branchId } = staffDashboardQuerySchema.parse(req.query);
        const data = await getStaffLiveDashboardService(staffActor(req), branchId);
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const startAssignedService = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const data = await bookingService.startStaffService(String(req.params.bookingId), staffActor(req));
        res.status(200).json({ success: true, message: "Service started successfully", data });
    } catch (error) {
        next(error);
    }
};

export const completeAssignedService = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { notes } = staffServiceCompletionSchema.parse(req.body ?? {});
        const data = await bookingService.completeStaffService(String(req.params.bookingId), staffActor(req), notes);
        res.status(200).json({ success: true, message: "Service completed successfully", data });
    } catch (error) {
        next(error);
    }
};
