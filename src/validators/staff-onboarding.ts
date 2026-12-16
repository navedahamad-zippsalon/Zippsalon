import { z } from "zod";
import { staffBankDetailsSchema } from "./staff-bank-details";
import { staffCommissionSchema, staffScheduleSchema, staffSalarySchema } from "./staff";

export const staffInvitationCreateSchema = z.object({
  salonId: z.string().uuid().optional(),
  staffName: z.string().trim().min(1).max(200).optional(),
  email: z.string().email().optional(),
  phone: z.string().trim().regex(/^[+]?[0-9\s()-]{7,20}$/).optional(),
  branchId: z.string().uuid().nullable().optional(),
  designation: z.string().trim().max(120).optional(),
  expiresInHours: z.number().int().min(1).max(720).optional(),
  sendEmail: z.boolean().optional().default(false),
  sendWhatsApp: z.boolean().optional().default(false),
  whatsAppConnectionId: z.string().uuid().optional(),
  whatsAppTemplateId: z.string().uuid().optional(),
}).passthrough();

export const staffInvitationListSchema = z.object({
  search: z.string().trim().max(160).optional(),
  branchId: z.string().uuid().optional(),
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "EXPIRED", "REVOKED"]).optional(),
  dateFrom: z.string().date().optional(),
  dateTo: z.string().date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).passthrough();

export const staffInvitationResendSchema = z.object({
  sendEmail: z.boolean().optional().default(false),
  sendWhatsApp: z.boolean().optional().default(false),
  whatsAppConnectionId: z.string().uuid().optional(),
  whatsAppTemplateId: z.string().uuid().optional(),
}).strict();

export const staffApplicationListSchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.enum(["DRAFT", "SUBMITTED", "PENDING_APPROVAL", "CHANGES_REQUESTED", "APPROVED", "REJECTED"]).optional(),
  search: z.string().trim().max(160).optional(),
  dateFrom: z.string().date().optional(),
  dateTo: z.string().date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).passthrough().superRefine((query, context) => {
  if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
    context.addIssue({ code: "custom", path: ["dateTo"], message: "dateTo must be on or after dateFrom" });
  }
});

export const staffApplicationApproveSchema = z.object({
  staffRoleId: z.string().uuid().optional(),
});

export const staffApplicationReviewReasonSchema = z.object({
  reason: z.string().trim().min(1).max(2000),
});

export const staffApplicationDocumentParamsSchema = z.object({
  id: z.string().uuid(),
  documentId: z.string().uuid(),
});

export const inviteCodeRequestSchema = z.object({
  inviteCode: z.string().trim().toUpperCase().regex(/^ZIPP-[A-Z0-9]{6}$/),
});

const normalizeEmptyDraftValues = (value: unknown): unknown => {
  if (typeof value === "string") return value.trim() ? value : undefined;
  if (Array.isArray(value)) {
    return value.map(normalizeEmptyDraftValues).filter((item) => item !== undefined);
  }
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).reduce<Record<string, unknown>>((result, [key, nestedValue]) => {
      const normalized = normalizeEmptyDraftValues(nestedValue);
      if (normalized !== undefined) result[key] = normalized;
      return result;
    }, {});
  }
  return value;
};

const normalizeOnboardingSubmission = (value: unknown): unknown => {
  const normalized = normalizeEmptyDraftValues(value);
  if (!normalized || typeof normalized !== "object" || Array.isArray(normalized)) return normalized;

  const data = { ...normalized } as Record<string, unknown>;
  const salary = data.salary;
  if (salary && typeof salary === "object" && !Array.isArray(salary) && Object.keys(salary).length === 0) {
    delete data.salary;
  }
  const commission = data.commission;
  if (commission && typeof commission === "object" && !Array.isArray(commission)
    && (commission as Record<string, unknown>).enabled === false) {
    delete data.commission;
  }
  return data;
};

export const staffInvitationDraftSchema = z.preprocess(normalizeEmptyDraftValues, z.object({
  personal: z.object({
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().max(100).optional(),
    gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).optional(),
    phone: z.string().trim().regex(/^[+]?[0-9\s()-]{7,20}$/).optional(),
    email: z.string().email().optional(),
    dateOfBirth: z.string().date().optional(),
  }).passthrough().optional(),
  employment: z.object({
    designation: z.string().trim().max(120).optional(),
    jobRole: z.string().trim().max(120).optional(),
    department: z.string().trim().max(120).optional(),
    employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "FREELANCER"]).optional(),
    joiningDate: z.string().date().optional(),
    reportingManagerId: z.string().uuid().optional(),
    experienceYears: z.number().min(0).max(80).optional(),
    employmentStatus: z.enum(["ACTIVE", "INACTIVE", "ON_LEAVE", "SUSPENDED"]).optional(),
  }).passthrough().optional(),
  professional: z.object({
    specialization: z.string().max(500).optional(),
    skills: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
    serviceIds: z.array(z.string().uuid()).max(200).optional(),
    serviceCategoryIds: z.array(z.string().uuid()).max(100).optional(),
    certifications: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
    languagesKnown: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  }).passthrough().optional(),
  bankDetails: staffBankDetailsSchema.optional(),
  salary: staffSalarySchema.partial().optional(),
  commission: staffCommissionSchema.partial().optional(),
  schedule: staffScheduleSchema.optional(),
  documents: z.array(z.object({
    id: z.string().uuid(),
    documentType: z.enum(["AADHAAR", "PAN", "ADDRESS_PROOF", "PROFESSIONAL_CERTIFICATE", "EXPERIENCE_LETTER", "BANK_PROOF", "EMPLOYMENT_AGREEMENT", "OTHER"]),
  }).passthrough()).optional(),
  access: z.object({
    requestAccountAccess: z.boolean(),
  }).passthrough().optional(),
  completed: z.array(z.enum(["personal", "employment", "professional", "bank", "salaryCommission", "schedule", "documents", "access"])).optional(),
}).passthrough());

export const staffOnboardingSubmitSchema = z.preprocess(normalizeOnboardingSubmission, z.object({
  personal: z.object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().max(100).optional(),
    gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).optional(),
    phone: z.string().trim().regex(/^[+]?[0-9\s()-]{7,20}$/),
    email: z.string().email().optional(),
    dateOfBirth: z.string().date().optional(),
    profilePhotoUrl: z.string().url().optional(),
    whatsappNumber: z.string().trim().max(30).optional(),
    alternateMobileNumber: z.string().trim().max(30).optional(),
    address: z.string().trim().max(500).optional(),
    country: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    city: z.string().trim().max(100).optional(),
    pincode: z.string().trim().max(20).optional(),
    emergencyContactName: z.string().trim().max(120).optional(),
    emergencyContactNumber: z.string().trim().max(30).optional(),
  }),
  employment: z.object({
    designation: z.string().trim().max(120).optional(),
    jobRole: z.string().trim().max(120).optional(),
    department: z.string().trim().max(120).optional(),
    employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "FREELANCER"]).optional(),
    joiningDate: z.string().date(),
    reportingManagerId: z.string().uuid().optional(),
    experienceYears: z.number().min(0).max(80).optional(),
    employmentStatus: z.enum(["ACTIVE", "INACTIVE", "ON_LEAVE", "SUSPENDED"]).optional(),
  }),
  professional: z.object({
    specialization: z.string().max(500).optional(),
    skills: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
    serviceIds: z.array(z.string().uuid()).max(200).optional(),
    serviceCategoryIds: z.array(z.string().uuid()).max(100).optional(),
    certifications: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
    languagesKnown: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  }).optional(),
  bankDetails: staffBankDetailsSchema.optional(),
  salary: staffSalarySchema.optional(),
  commission: staffCommissionSchema.optional(),
  schedule: staffScheduleSchema.optional(),
  access: z.object({ requestAccountAccess: z.boolean().default(false) }).passthrough().optional(),
}).passthrough());
