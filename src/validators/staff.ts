import { z } from "zod";
import { AttendanceStatus, StaffAvailabilityStatus } from "@prisma/client";
import { staffBankDetailsSchema } from "./staff-bank-details";

const staffProfileInputSchema = z.object({
    personal: z.object({
        profilePhotoUrl: z.string().url().optional(),
        whatsappNumber: z.string().min(5).max(30).optional(),
        alternateMobileNumber: z.string().min(5).max(30).optional(),
        address: z.string().max(500).optional(),
        country: z.string().max(100).optional(),
        state: z.string().max(100).optional(),
        city: z.string().max(100).optional(),
        pincode: z.string().max(20).optional(),
        emergencyContactName: z.string().max(120).optional(),
        emergencyContactNumber: z.string().min(5).max(30).optional(),
        emergencyRelationship: z.string().max(60).optional(),
    }).optional(),
    employment: z.object({
        designation: z.string().max(120).optional(),
        jobRole: z.string().max(120).optional(),
        department: z.string().max(120).optional(),
        employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "FREELANCER"]).optional(),
        joiningDate: z.string().date(),
        reportingManagerId: z.string().uuid().optional(),
        employmentStatus: z.enum(["ACTIVE", "INACTIVE", "ON_LEAVE", "SUSPENDED"]).optional(),
        experienceYears: z.number().min(0).max(80).optional(),
        previousCompany: z.string().max(160).optional(),
        previousDesignation: z.string().max(120).optional(),
        description: z.string().max(2000).optional(),
    }),
    professional: z.object({
        specialization: z.string().max(500).optional(),
        skills: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
        serviceCategoryIds: z.array(z.string().uuid()).max(100).optional(),
        serviceIds: z.array(z.string().uuid()).max(200).optional(),
        certifications: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
        professionalQualification: z.string().max(500).optional(),
        languagesKnown: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
        bio: z.string().max(5000).optional(),
        portfolioImages: z.array(z.string().url()).max(50).optional(),
    }).optional(),
    salary: z.object({
        salaryType: z.enum(["FIXED", "HOURLY", "DAILY", "COMMISSION_BASED"]),
        basicSalary: z.number().min(0).optional(),
        allowances: z.number().min(0).optional(),
        incentives: z.number().min(0).optional(),
        paymentFrequency: z.enum(["MONTHLY", "WEEKLY", "DAILY"]).optional(),
        paymentMethod: z.enum(["BANK_TRANSFER", "CASH", "UPI", "CHEQUE", "OTHER"]).optional(),
        effectiveDate: z.string().date(),
        status: z.enum(["ACTIVE", "ON_HOLD", "ENDED"]).optional(),
        notes: z.string().max(2000).optional(),
    }).optional(),
    commission: z.object({
        enabled: z.boolean(),
        commissionType: z.enum(["PERCENTAGE", "FIXED_PER_SERVICE", "SERVICE_WISE", "CATEGORY_WISE"]),
        defaultCommissionPercent: z.number().min(0).max(100).optional(),
        defaultFixedCommission: z.number().min(0).optional(),
        effectiveDate: z.string().date(),
        isActive: z.boolean().optional(),
        rules: z.array(z.object({
            serviceId: z.string().uuid().optional(),
            categoryId: z.string().uuid().optional(),
            rateType: z.enum(["PERCENTAGE", "FIXED"]),
            rate: z.number().min(0),
        }).refine((rule) => Boolean(rule.serviceId) !== Boolean(rule.categoryId), {
            message: "Each commission rule must target exactly one service or category",
        })).max(200).optional(),
    }).optional(),
    schedule: z.object({
        workingDays: z.array(z.enum(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"])).max(7).optional(),
        weeklyOffDays: z.array(z.enum(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"])).max(7).optional(),
        shiftStartTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
        shiftEndTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
        breakStartTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
        breakEndTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
        leaveEligibility: z.boolean().optional(),
        appointmentAvailability: z.boolean().optional(),
        maximumDailyBookings: z.number().int().min(1).max(500).nullable().optional(),
        isActive: z.boolean().optional(),
    }).optional(),
    bankDetails: staffBankDetailsSchema.optional(),
});

const staffProfilePatchSchema = z.object({
    personal: staffProfileInputSchema.shape.personal,
    employment: staffProfileInputSchema.shape.employment.partial().optional(),
    professional: staffProfileInputSchema.shape.professional,
    salary: staffProfileInputSchema.shape.salary,
    commission: staffProfileInputSchema.shape.commission,
    schedule: staffProfileInputSchema.shape.schedule,
}).partial();

export const addStaffSchema = z.object({
    salonId: z.string().uuid("Invalid salonId format"),
    role: z.string().optional(),
    isActive: z.boolean().optional(),
    staffRoleId: z.string().uuid().optional(),
    user: z.object({
        id: z.string().uuid().optional(),
        firstName: z.string().min(2, "First name must be at least 2 characters"),
        lastName: z.string().optional(),
        email: z.string().email("Invalid email format"),
        phone: z.string().min(5, "Phone is required"),
        countryCode: z.string().optional(),
        password: z.string().min(6).optional(),
        gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).optional(),
        dob: z.string().date().optional(),
    }),
    branchId: z.string().uuid().optional(),
    profile: staffProfileInputSchema.optional(),
}).passthrough().superRefine((payload, context) => {
    if (!payload.profile) return;
    if (!payload.user.lastName?.trim()) {
        context.addIssue({ code: "custom", path: ["user", "lastName"], message: "Last name is required for a complete staff profile" });
    }
    if (!/^\+?[0-9\s()-]{7,20}$/.test(payload.user.phone)) {
        context.addIssue({ code: "custom", path: ["user", "phone"], message: "Enter a valid mobile number" });
    }
});

export const updateStaffSchema = z.object({
    role: z.string().optional(),
    isActive: z.boolean().optional(),
    staffRoleId: z.string().uuid().optional(),
    salonId: z.string().uuid().optional(),
    branchId: z.string().uuid().nullable().optional(),
    user: z.object({
        firstName: z.string().min(2).optional(),
        lastName: z.string().optional(),
        email: z.string().email().optional(),
        phone: z.string().min(5).optional(),
        countryCode: z.string().min(1).optional(),
        gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).nullable().optional(),
        dob: z.string().date().nullable().optional(),
    }).optional(),
    profile: staffProfilePatchSchema.optional(),
}).passthrough();

export const markAttendanceSchema = z.object({
    staffId: z.string().uuid("Invalid staffId format"),
    date: z.string().min(1, "Date is required"),
    status: z.nativeEnum(AttendanceStatus),
}).passthrough();

const staffDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const staffLiveQuerySchema = z.object({
    staffId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
});

export const staffDashboardQuerySchema = z.object({
    branchId: z.string().uuid().optional(),
});

export const staffScheduleQuerySchema = z.object({
    date: staffDateSchema.optional(),
    startDate: staffDateSchema.optional(),
    endDate: staffDateSchema.optional(),
    branchId: z.string().uuid().optional(),
    staffId: z.string().uuid().optional(),
}).superRefine((query, context) => {
    if (query.date && (query.startDate || query.endDate)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ["date"], message: "Use either date or a startDate/endDate range." });
    }
    if (Boolean(query.startDate) !== Boolean(query.endDate)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ["endDate"], message: "startDate and endDate must be provided together." });
    }
});

export const staffAvailabilityUpdateSchema = z.object({
    status: z.enum(["ACTIVE", "INACTIVE"]),
});

export const staffAttendanceSessionSchema = z.object({
    branchId: z.string().uuid().optional(),
    latitude: z.number().finite().min(-90).max(90).optional(),
    longitude: z.number().finite().min(-180).max(180).optional(),
    accuracyMeters: z.number().finite().min(0).optional(),
}).default({});

export const staffSlotParamsSchema = z.object({
    slotId: z.string().regex(/^open_[A-Za-z0-9_-]{20,}$/),
});

export const staffSlotUpdateSchema = z.object({
    isEnabled: z.boolean(),
    reason: z.string().trim().min(1).max(500).optional(),
});

export const staffServiceCompletionSchema = z.object({
    notes: z.string().trim().max(1000).optional(),
}).default({});

export const staffCommissionSchema = z.object({
    enabled: z.boolean(),
    commissionType: z.enum(["PERCENTAGE", "FIXED_PER_SERVICE", "SERVICE_WISE", "CATEGORY_WISE"]),
    defaultCommissionPercent: z.number().min(0).max(100).optional(),
    defaultFixedCommission: z.number().min(0).optional(),
    effectiveDate: z.string().date(),
    isActive: z.boolean().optional(),
    rules: z.array(z.object({
        serviceId: z.string().uuid().optional(),
        categoryId: z.string().uuid().optional(),
        rateType: z.enum(["PERCENTAGE", "FIXED"]),
        rate: z.number().min(0),
    }).refine((rule) => Boolean(rule.serviceId) !== Boolean(rule.categoryId), {
        message: "Each commission rule must target exactly one service or category",
    })).max(200).optional(),
});

export const staffScheduleSchema = z.object({
    workingDays: z.array(z.enum(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"])).max(7).optional(),
    weeklyOffDays: z.array(z.enum(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"])).max(7).optional(),
    shiftStartTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
    shiftEndTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
    breakStartTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
    breakEndTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
    leaveEligibility: z.boolean().optional(),
    appointmentAvailability: z.boolean().optional(),
    maximumDailyBookings: z.number().int().min(1).max(500).nullable().optional(),
    isActive: z.boolean().optional(),
});

export const staffSalarySchema = z.object({
    salaryType: z.enum(["FIXED", "HOURLY", "DAILY", "COMMISSION_BASED"]),
    basicSalary: z.number().min(0).nullable().optional(),
    allowances: z.number().min(0).optional(),
    incentives: z.number().min(0).optional(),
    paymentFrequency: z.enum(["MONTHLY", "WEEKLY", "DAILY"]).nullable().optional(),
    paymentMethod: z.enum(["BANK_TRANSFER", "CASH", "UPI", "CHEQUE", "OTHER"]).nullable().optional(),
    effectiveDate: z.string().date(),
    status: z.enum(["ACTIVE", "ON_HOLD", "ENDED"]).optional(),
    notes: z.string().max(2000).nullable().optional(),
});

export const staffDocumentMetadataSchema = z.object({
    documentType: z.enum(["AADHAAR", "PAN", "ADDRESS_PROOF", "PROFESSIONAL_CERTIFICATE", "EXPERIENCE_LETTER", "BANK_PROOF", "EMPLOYMENT_AGREEMENT", "OTHER"]),
    documentNumber: z.string().trim().max(100).optional(),
    expiryDate: z.string().date().optional(),
});

export const staffStatusSchema = z.object({
    status: z.enum(["ACTIVE", "INACTIVE", "ON_LEAVE", "SUSPENDED"]),
});

export const staffAttendanceQuerySchema = z.object({
    salonId: z.string().uuid().optional(),
    vendorId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    staffId: z.string().uuid().optional(),
    status: z.string().trim().toUpperCase().pipe(z.nativeEnum(AttendanceStatus)).optional(),
    search: z.string().trim().max(120).optional(),
    date: z.string().date().optional(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must use YYYY-MM").optional(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).passthrough().superRefine((query, context) => {
    if (query.startDate && query.endDate && query.startDate > query.endDate) {
        context.addIssue({ code: "custom", path: ["endDate"], message: "endDate must be on or after startDate" });
    }
});

// `passthrough` deliberately keeps this tolerant of unrelated query-string
// values (for example an accidentally serialized AbortSignal) while only the
// fields below are used by the staff listing.
export const staffListQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).default(10),
    search: z.string().trim().optional(),
    salonId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
    role: z.string().trim().min(1).optional(),
    designation: z.string().trim().min(1).optional(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must use YYYY-MM").optional(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
    attendanceStartDate: z.string().date().optional(),
    attendanceEndDate: z.string().date().optional(),
    sortBy: z.enum(["createdAt", "name", "designation", "status"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
}).passthrough().transform((query) => ({
    ...query,
    // The list stays server-paginated even when a client sends a larger value.
    limit: Math.min(query.limit, 100),
}));
