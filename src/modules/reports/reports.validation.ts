import { BillingPaymentStatus, BookingStatus, PaymentMethod, PaymentStatus } from "@prisma/client";
import { z } from "zod";

const uuid = z.string().uuid();
const date = z.string().date();

const reportQueryBaseSchema = z.object({
  vendorId: uuid.optional(),
  salonId: uuid.optional(),
  branchId: uuid.optional(),
  staffId: uuid.optional(),
  customerId: uuid.optional(),
  serviceId: uuid.optional(),
  productId: uuid.optional(),
  categoryId: uuid.optional(),
  bookingId: uuid.optional(),
  invoiceId: uuid.optional(),
  period: z.enum(["today", "yesterday", "last7days", "last30days", "thisWeek", "lastWeek", "thisMonth", "lastMonth", "custom"]).optional(),
  startDate: date.optional(),
  endDate: date.optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  search: z.string().trim().max(200).optional(),
  status: z.string().trim().max(40).optional(),
  bookingStatus: z.nativeEnum(BookingStatus).optional(),
  attendanceStatus: z.enum(["PRESENT", "ABSENT", "HALF_DAY"]).optional(),
  paymentStatus: z.nativeEnum(BillingPaymentStatus).optional(),
  transactionStatus: z.nativeEnum(PaymentStatus).optional(),
  paymentMethod: z.nativeEnum(PaymentMethod).optional(),
  bookingSource: z.string().trim().max(40).optional(),
  designation: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.string().trim().max(40).optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

function validateDateRange(query: { startDate?: string; endDate?: string; timezone?: string }, context: z.RefinementCtx) {
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    context.addIssue({ code: "custom", path: ["startDate"], message: "startDate must be before or equal to endDate." });
  }
  if (query.timezone) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: query.timezone });
    } catch {
      context.addIssue({ code: "custom", path: ["timezone"], message: "timezone must be a valid IANA timezone." });
    }
  }
}

export const reportQuerySchema = reportQueryBaseSchema.superRefine(validateDateRange);

export const reportExportQuerySchema = reportQueryBaseSchema.extend({
  format: z.enum(["csv", "xlsx", "pdf", "html"]).default("csv"),
}).superRefine(validateDateRange);

const reportFilterSchema = reportQueryBaseSchema.omit({ page: true, limit: true }).partial().superRefine(validateDateRange);

export const reportWhatsAppRequestSchema = z.object({
  recipient: z.string().trim().min(8).max(20),
  format: z.enum(["pdf", "xlsx"]).default("pdf"),
  filters: reportFilterSchema.default({}),
  includeSummary: z.boolean().default(true),
  templateId: uuid.optional(),
  templateVariables: z.union([
    z.array(z.string().max(1000)),
    z.record(z.string(), z.string().max(1000)),
  ]).optional(),
});

export const reportWhatsAppShareQuerySchema = reportQueryBaseSchema.extend({
  recipient: z.string().trim().min(8).max(20).optional(),
  format: z.enum(["csv", "xlsx", "pdf", "html"]).default("pdf"),
}).superRefine(validateDateRange);

export type ReportQuery = z.infer<typeof reportQuerySchema>;
