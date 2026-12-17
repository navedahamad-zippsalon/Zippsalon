import { z } from "zod";

const reviewText = z.string().max(5000).optional();

export const customerReviewCreateSchema = z.object({
  bookingId: z.string().uuid(),
  customerId: z.never().optional(),
  salonId: z.string().uuid().optional(),
  reviewType: z.enum(["SALON", "SERVICE"]).default("SALON"),
  bookingServiceId: z.string().uuid().optional(),
  serviceId: z.string().uuid().optional(),
  rating: z.number().int().min(1).max(5),
  reviewText,
  comment: reviewText,
  staffId: z.string().uuid().optional(),
}).passthrough().superRefine((value, context) => {
  if (value.reviewType === "SERVICE" && (!value.bookingServiceId || !value.serviceId)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Service reviews require bookingServiceId and serviceId.",
      path: ["bookingServiceId"],
    });
  }
  if (value.reviewType === "SALON" && (value.bookingServiceId || value.serviceId)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Salon reviews cannot include service identifiers.",
      path: ["reviewType"],
    });
  }
});

export const customerReviewUpdateSchema = z.object({
  rating: z.number().int().min(1).max(5).optional(),
  reviewText,
  comment: reviewText,
}).strict().refine((value) => Object.keys(value).length > 0, "Provide a rating or review text to update.");

export const customerReviewListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  salonId: z.string().uuid().optional(),
  serviceId: z.string().uuid().optional(),
  reviewType: z.enum(["SALON", "SERVICE"]).optional(),
  status: z.enum(["PENDING", "APPROVED", "PUBLISHED", "HIDDEN", "REJECTED"]).optional(),
}).strict();

export const adminReviewListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  customerName: z.string().trim().max(120).optional(),
  customerMobile: z.string().trim().max(32).optional(),
  salonName: z.string().trim().max(120).optional(),
  serviceName: z.string().trim().max(120).optional(),
  salonId: z.string().uuid().optional(),
  serviceId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  reviewType: z.enum(["SALON", "SERVICE"]).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  status: z.enum(["PENDING", "APPROVED", "PUBLISHED", "HIDDEN", "REJECTED", "DELETED"]).optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]).optional(),
  startDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  endDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  sortBy: z.enum(["createdAt", "rating", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}).strict().refine((value) => !value.startDate || !value.endDate || new Date(value.startDate) <= new Date(value.endDate), {
  path: ["endDate"],
  message: "End date must be on or after start date.",
});

export const adminReviewExportQuerySchema = adminReviewListQuerySchema.extend({
  format: z.enum(["csv", "pdf"]),
});

export const adminReviewSalonQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
}).strict();

export const adminReviewServiceQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  salonId: z.string().uuid().optional(),
}).strict();

export const adminModerationRequestQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  salonId: z.string().uuid().optional(),
}).strict();

export const adminReviewSummaryQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
}).strict();

export const reviewModerationDecisionSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(5000).optional(),
}).strict().default({});

export const reviewVisibilitySchema = z.object({
  visibility: z.enum(["PUBLIC", "PRIVATE"]),
  reason: z.string().trim().max(1000).optional(),
}).strict();

export const reviewModerationRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  description: z.string().trim().max(2000).optional(),
}).strict();

export const reviewModerationRequestDecisionSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
}).strict().default({});

export const reviewIdParamsSchema = z.object({
  id: z.string().uuid(),
}).passthrough();

export const bookingIdParamsSchema = z.object({
  bookingId: z.string().uuid(),
}).passthrough();

export const publicReviewSalonParamsSchema = z.object({
  salonId: z.string().uuid(),
}).passthrough();

export const publicReviewServiceParamsSchema = z.object({
  serviceId: z.string().uuid(),
}).passthrough();

export const publicReviewListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  reviewType: z.enum(["SALON", "SERVICE"]).optional(),
  serviceId: z.string().uuid().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
}).strict();

export const adminReviewStatusSchema = z.object({
  status: z.enum(["PUBLISHED", "HIDDEN", "REJECTED"]),
  reason: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(5000).optional(),
}).strict();

export const reviewModerationRequestIdParamsSchema = z.object({
  requestId: z.string().uuid(),
}).passthrough();
