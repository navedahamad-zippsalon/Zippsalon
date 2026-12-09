import { z } from "zod";
import { BookingStatus, InventoryConsumptionUnit, PaymentMethod } from "@prisma/client";

const bookingDateTimeSchema = z.string().datetime({ offset: true });
const customerDateOfBirthSchema = z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter date of birth as YYYY-MM-DD.")
    .refine((value) => {
        const date = new Date(`${value}T00:00:00.000Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    }, "Enter a valid date of birth.");

export const createBookingSchema = z.object({
    vendorId: z.string().uuid().optional(),
    salonId: z.string().uuid().optional(),
    branchId: z.string().uuid().nullable().optional(),
    customerId: z.string().uuid().optional(),
    customerData: z.object({
        fullName: z.string().trim().min(1).max(160).optional(),
        firstName: z.string().trim().min(1).max(80).optional(),
        lastName: z.string().trim().max(80).optional(),
        email: z.string().email().optional().or(z.literal("")),
        phone: z.string().trim().min(8).max(20).optional(),
        mobile: z.string().trim().min(8).max(20).optional(),
        countryCode: z.string().trim().min(1).max(5).optional(),
        gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY", "Male", "Female", "Other"]).optional(),
        address: z.string().trim().max(500).optional(),
        age: z.number().int().min(0).max(120).optional(),
        dob: customerDateOfBirthSchema.optional(),
    }).optional(),
    customer: z.object({
        fullName: z.string().trim().min(1).max(160).optional(),
        firstName: z.string().trim().min(1).max(80).optional(),
        lastName: z.string().trim().max(80).optional(),
        email: z.string().email().optional().or(z.literal("")),
        mobile: z.string().trim().min(8).max(20).optional(),
        phone: z.string().trim().min(8).max(20).optional(),
        countryCode: z.string().trim().min(1).max(5).optional(),
        gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY", "Male", "Female", "Other"]).optional(),
        address: z.string().trim().max(500).optional(),
        age: z.number().int().min(0).max(120).optional(),
        dob: customerDateOfBirthSchema.optional(),
    }).optional(),
    staffId: z.preprocess(
        (value) => value === "ANY_AVAILABLE" || value === "" || value === null ? undefined : value,
        z.string().uuid().optional(),
    ),
    bookingDate: bookingDateTimeSchema,
    notes: z.string().optional(),
    couponCode: z.string().trim().min(1).optional(),
    discount: z.number().min(0).max(100).optional(),
    taxType: z.enum(["CGST_SGST", "IGST"]).optional(),
    items: z.array(
        z.object({
            serviceId: z.string().uuid().optional(),
            comboId: z.string().uuid().optional(),
            name: z.string().min(1, "Item name is required"),
            price: z.number().nonnegative("Price must be non-negative").or(z.string()),
            quantity: z.number().int().positive().optional(),
        })
    ).min(1, "At least one service is required"),
    payment: z.object({
        amount: z.number().nonnegative().or(z.string()),
        method: z.nativeEnum(PaymentMethod),
        transactionId: z.string().optional(),
    }).optional(),
}).passthrough().refine((data) => {
    const customer = data.customer ?? data.customerData;
    return Boolean(data.customerId || customer?.mobile || customer?.phone);
}, { message: "A customerId or customer mobile number is required" });

export const customerBookingCreateSchema = z.object({
    salonId: z.string().uuid(),
    branchId: z.string().uuid().nullable().optional(),
    staffId: z.preprocess(
        (value) => typeof value === "string" && ["ANY_AVAILABLE", "ANY"].includes(value.trim().toUpperCase()) ? undefined : value,
        z.string().uuid().optional(),
    ),
    bookingDate: bookingDateTimeSchema,
    notes: z.string().max(2000).optional(),
    couponCode: z.string().trim().min(1).max(100).optional(),
    items: z.array(z.object({
        serviceId: z.string().uuid().optional(),
        comboId: z.string().uuid().optional(),
        quantity: z.number().int().positive().max(100).optional(),
    }).strict().refine((item) => Boolean(item.serviceId) !== Boolean(item.comboId), {
        message: "Choose exactly one service or package for each item",
    })).min(1).max(50),
}).passthrough();

export const customerBookingCancellationSchema = z.object({
    reason: z.string().trim().min(1).max(500).optional(),
}).strict();

export const customerBookingPaymentInitiateSchema = z.object({
    useWallet: z.boolean().default(false),
}).strict();

export const customerBookingPaymentVerifySchema = z.object({
    razorpayOrderId: z.string().trim().min(1).max(255),
    razorpayPaymentId: z.string().trim().min(1).max(255),
    razorpaySignature: z.string().regex(/^[a-f\d]{64}$/i, "Invalid Razorpay signature"),
}).strict();

export const updateBookingSchema = z.object({
    status: z.nativeEnum(BookingStatus).optional(),
    bookingDate: bookingDateTimeSchema.optional(),
    staffId: z.string().uuid().optional(),
    notes: z.string().optional(),
    totalAmount: z.number().nonnegative().or(z.string().regex(/^\d+(\.\d+)?$/)).optional(),
    discount: z.number().min(0).max(100).or(z.string().regex(/^\d+(\.\d+)?$/)).optional(),
    items: z.array(z.object({
        serviceId: z.string().uuid().optional(),
        comboId: z.string().uuid().optional(),
        name: z.string().trim().min(1),
        price: z.number().nonnegative().or(z.string().regex(/^\d+(\.\d+)?$/)),
        quantity: z.number().int().positive().optional(),
    })).min(1).optional(),
    vendorId: z.string().uuid().optional(),
    salonId: z.string().uuid().optional(),
    branchId: z.string().uuid().nullable().optional(),
}).passthrough();

export const updateBookingStatusSchema = z.object({
    status: z.nativeEnum(BookingStatus),
});

export const updateBookingServiceStatusSchema = z.object({
    status: z.enum(["PENDING", "COMPLETED", "CANCELLED"]),
});
export const bookingServiceStatusParamsSchema = z.object({
    id: z.string().uuid(),
    bookingServiceId: z.string().uuid(),
});

export const addPaymentSchema = z.object({
    amount: z.number().positive("Payment amount must be greater than zero").or(z.string()),
    method: z.nativeEnum(PaymentMethod),
    transactionId: z.string().optional(),
}).passthrough();

export const bookingInventoryConsumptionAdjustmentSchema = z.object({
    items: z.array(z.object({
        id: z.string().uuid(),
        quantity: z.number().finite().min(0).max(99_999_999.999999)
            .or(z.string().regex(/^\d+(\.\d{1,6})?$/)),
        adjustmentReason: z.string().trim().max(500).optional(),
    })).min(1).max(1000),
});
export const bookingInventoryConsumptionCreateSchema = z.object({
    items: z.array(z.object({
        stockId: z.string().uuid(),
        serviceId: z.string().uuid(),
        quantity: z.number().finite().positive().max(99_999_999.999999)
            .or(z.string().regex(/^\d+(\.\d{1,6})?$/)),
        unit: z.nativeEnum(InventoryConsumptionUnit),
        adjustmentReason: z.string().trim().max(500).optional(),
    })).max(1000),
});
export const bookingInventoryConsumptionUpdateSchema = z.object({
    quantity: z.number().finite().positive().max(99_999_999.999999)
        .or(z.string().regex(/^\d+(\.\d{1,6})?$/)),
    adjustmentReason: z.string().trim().max(500).optional(),
});
export const bookingInventoryProductQuerySchema = z.object({
    categoryId: z.string().uuid().optional(),
});
export const bookingInventoryConsumptionItemParamsSchema = z.object({
    id: z.string().uuid(),
    consumptionId: z.string().uuid(),
});

const bookingFilterParams = {
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    search: z.string().trim().max(160).optional(),
    vendorId: z.string().optional(),
    salonId: z.string().optional(),
    branchId: z.string().optional(),
    staffId: z.string().optional(),
    serviceId: z.string().optional(),
    customerId: z.string().optional(),
    status: z.string().trim().max(40).optional(),
    bookingStatus: z.string().trim().max(40).optional(),
    paymentStatus: z.string().trim().max(40).optional(),
    bookingSource: z.string().trim().max(20).optional(),
    source: z.string().trim().max(20).optional(),
    bookingDate: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    dateFrom: z.string().optional(),
    dateTo: z.string().optional(),
    createdFrom: z.string().optional(),
    createdTo: z.string().optional(),
    updatedFrom: z.string().optional(),
    updatedTo: z.string().optional(),
    sortBy: z.string().trim().max(40).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
};

export const bookingListQuerySchema = z.object(bookingFilterParams).passthrough();
export const bookingFilterOptionsQuerySchema = z.object({
    ...bookingFilterParams,
    limit: z.coerce.number().int().min(1).max(100).default(100),
}).passthrough();
