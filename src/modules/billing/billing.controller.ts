import { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { AuthRequest } from "../../common/middleware/auth.middleware";
import * as billingService from "./billing.service";
import {
  couponIdParamsSchema,
  couponListQuerySchema,
  couponManagementSchema,
  couponStatusSchema,
} from "../customer/customer-commerce.validation";
import {
  billingReportQuerySchema,
  billingDashboardQuerySchema,
  billingBookingsQuerySchema,
  bookingBillingSearchQuerySchema,
  couponValidationSchema,
  couponScopeQuerySchema,
  bookingSearchQuerySchema,
  pendingBookingsQuerySchema,
  customerSearchQuerySchema,
  customerHistoryQuerySchema,
  customerBookingsQuerySchema,
  customerIdParamsSchema,
  bookingIdParamsSchema,
  createInvoiceSchema,
  createInvoicePaymentSchema,
  invoiceIdParamsSchema,
  invoiceListQuerySchema,
  invoicePaymentQuerySchema,
  invoiceRefundSchema,
  invoiceCreditNoteSchema,
  updateInvoiceSchema,
  addUpsellServicesSchema,
  addInvoiceServicesSchema,
  addInvoiceProductsSchema,
  upsellServicesQuerySchema,
  upsellRecommendationsQuerySchema,
  upsellRecommendationsSchema,
  upsellHistoryQuerySchema,
  upsellInvoiceItemParamsSchema,
  billingCatalogQuerySchema,
  invoiceRevisionSchema,
  invoiceApplyCouponSchema,
  invoiceRemoveCouponSchema,
  invoiceWhatsAppShareSchema,
  invoiceShareTokenParamsSchema,
} from "./billing.validation";

const actor = (req: AuthRequest) => ({
  userId: req.user!.userId,
  roles: req.user!.roles,
  salonId: req.user!.salonId,
});

const hideIdempotencyFields = <T extends { idempotencyKey?: string | null; idempotencyRequestHash?: string | null }>(record: T) => {
  const { idempotencyKey: _idempotencyKey, idempotencyRequestHash: _idempotencyRequestHash, ...visible } = record;
  return visible;
};

type InvoiceGSTFieldsInput = Pick<
  Awaited<ReturnType<typeof billingService.getInvoice>>,
  "taxCalculationSnapshot" | "taxMode" | "salonGstin" | "taxPricingMode" | "totalGst" | "subtotal" | "discount" | "couponDiscount" | "grandTotal"
>;

function invoiceGSTFields(invoice: InvoiceGSTFieldsInput) {
  const rawSnapshot = invoice.taxCalculationSnapshot;
  const snapshot = rawSnapshot && typeof rawSnapshot === "object" && !Array.isArray(rawSnapshot)
    ? rawSnapshot as Prisma.JsonObject
    : null;
  const snapshotPercentage = snapshot?.gstPercentage;
  return {
    gstEnabled: invoice.taxMode === "GST",
    gstName: typeof snapshot?.gstName === "string" ? snapshot.gstName : null,
    gstNumber: invoice.salonGstin,
    gstPercentage: typeof snapshotPercentage === "string" || typeof snapshotPercentage === "number"
      ? snapshotPercentage
      : null,
    gstType: invoice.taxPricingMode,
    gstAmount: invoice.totalGst,
    totalAmount: invoice.subtotal,
    discountAmount: Number(invoice.discount) + Number(invoice.couponDiscount),
    finalAmount: invoice.grandTotal,
    gstSnapshot: invoice.taxCalculationSnapshot,
  };
}

function localSalonLogoPath(logoUrl: string | null) {
  if (!logoUrl?.startsWith("/public/uploads/")) return null;
  const resolved = path.resolve(process.cwd(), logoUrl.slice(1));
  const publicRoot = `${path.resolve(process.cwd(), "public")}${path.sep}`;
  if (!resolved.toLowerCase().startsWith(publicRoot.toLowerCase())
    || !/\.(png|jpe?g)$/i.test(resolved)
    || !fs.existsSync(resolved)) {
    return null;
  }
  return resolved;
}

function writeInvoicePdf(invoice: Awaited<ReturnType<typeof billingService.getSharedInvoice>>, res: Response, next: NextFunction) {
  const filename = `${invoice.invoiceNumber.replace(/[^A-Z0-9-]/gi, "")}.pdf`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "private, no-store");
  const document = new PDFDocument({ size: "A4", margin: 48 });
  document.on("error", next);
  document.pipe(res);
  const logoPath = localSalonLogoPath(invoice.salonLogo);
  if (logoPath) document.image(logoPath, { fit: [100, 64], align: "center" }).moveDown(0.5);
  document.fontSize(20).text(invoice.salonName, { align: "center" });
  document.moveDown(0.3).fontSize(10).text(invoice.salonAddress ?? "", { align: "center" });
  document.moveDown().fontSize(16).text(invoice.taxMode === "GST" ? "TAX INVOICE" : "INVOICE", { align: "center" });
  document.moveDown().fontSize(10);
  document.text(`Invoice: ${invoice.invoiceNumber}`);
  document.text(`Date: ${invoice.invoiceDate.toISOString().slice(0, 10)}`);
  if (invoice.bookingId) document.text(`Booking: ${invoice.bookingId}`);
  document.text(`Customer: ${invoice.customerName}`);
  document.text(`Mobile: ${invoice.customerMobile}`);
  if (invoice.customerEmail) document.text(`Email: ${invoice.customerEmail}`);
  if (invoice.customerAddress) document.text(`Address: ${invoice.customerAddress}`);
  if (invoice.customerGstin) document.text(`Customer GSTIN: ${invoice.customerGstin}`);
  if (invoice.customerBusinessName) document.text(`Business name: ${invoice.customerBusinessName}`);
  if (invoice.customerGstAddress) document.text(`Customer GST billing address: ${invoice.customerGstAddress}`);
  if (invoice.branchName) document.text(`Branch: ${invoice.branchName}`);
  if (invoice.salonPhone) document.text(`Salon contact: ${invoice.salonPhone}`);
  if (invoice.salonEmail) document.text(`Salon email: ${invoice.salonEmail}`);
  if (invoice.taxMode === "GST") {
    if (invoice.salonGstin) document.text(`GSTIN: ${invoice.salonGstin}`);
    document.text(`Prices: GST ${invoice.taxPricingMode.toLowerCase()}`);
    if (invoice.placeOfSupplyStateCode) document.text(`Place of supply state code: ${invoice.placeOfSupplyStateCode}`);
  }
  document.moveDown();
  document.font("Helvetica-Bold").text("Item", 48, document.y, { continued: true, width: 105 });
  document.text("Staff", 153, document.y, { continued: true, width: 70 });
  document.text("Qty", 223, document.y, { continued: true, width: 25, align: "right" });
  document.text("Rate", 248, document.y, { continued: true, width: 55, align: "right" });
  document.text("Discount", 303, document.y, { continued: true, width: 55, align: "right" });
  document.text("GST", 358, document.y, { continued: true, width: 75, align: "right" });
  document.text("Total", 433, document.y, { width: 114, align: "right" });
  document.font("Helvetica");
  for (const item of invoice.items) {
    const rowY = document.y + 5;
    document.text(item.serviceName, 48, rowY, { width: 105 });
    document.text(item.itemType === "PRODUCT" ? "-" : item.staffName ?? "-", 153, rowY, { width: 70 });
    document.text(String(item.quantity), 223, rowY, { width: 25, align: "right" });
    document.text(Number(item.unitPrice).toFixed(2), 248, rowY, { width: 55, align: "right" });
    document.text(Number(item.discountAmount).toFixed(2), 303, rowY, { width: 55, align: "right" });
    document.text(item.taxCategory ? `${Number(item.gstRate).toFixed(2)}% / ${Number(item.gstAmount).toFixed(2)}` : "-", 358, rowY, { width: 75, align: "right" });
    document.text(Number(item.finalAmount || Number(item.amount) - Number(item.discountAmount) + Number(item.gstAmount)).toFixed(2), 433, rowY, { width: 114, align: "right" });
    document.moveDown(0.5);
  }
  document.moveDown();
  const paymentMethods = [...new Set(invoice.payments
    .filter((payment) => payment.status === "COMPLETED")
    .map((payment) => payment.method))];
  const hasCategoryTaxBreakdown = invoice.items.some((item) => item.taxCategory);
  const taxTotals: Array<[string, number | string]> = invoice.taxMode === "GST"
    ? [
      ["Taxable amount", Number(invoice.taxableAmount)],
      ...(hasCategoryTaxBreakdown ? [
        ["Service subtotal", Number(invoice.serviceTaxableAmount)] as [string, number],
        [`Service GST (${Number(invoice.serviceGstRate)}%)`, Number(invoice.serviceGst)] as [string, number],
        ["Retail product subtotal", Number(invoice.productTaxableAmount)] as [string, number],
        [`Product GST (${Number(invoice.productGstRate)}%)`, Number(invoice.productGst)] as [string, number],
      ] : []),
      ["CGST", Number(invoice.cgst)],
      ["SGST", Number(invoice.sgst)],
      ["IGST", Number(invoice.igst)],
    ]
    : [];
  const totals: Array<[string, number | string]> = [
    ["Subtotal", Number(invoice.subtotal)],
    ["Discount", Number(invoice.discount)],
    [`Coupon (${invoice.couponCode ?? "Coupon"})`, Number(invoice.couponDiscount)],
    ...taxTotals,
    ["Grand total", Number(invoice.grandTotal)],
    ["Amount paid", Number(invoice.amountPaid)],
    ["Balance due", Number(invoice.balanceDue)],
    ["Payment method", paymentMethods.join(", ") || "Not recorded"],
    ["Payment status", invoice.paymentStatus],
  ];
  for (const [label, amount] of totals) {
    document.text(String(label), 335, document.y, { continued: true, width: 90 });
    document.text(typeof amount === "string" && !/^\d+(\.\d+)?$/.test(amount)
      ? amount
      : `INR ${Number(amount).toFixed(2)}`, { align: "right" });
  }
  if (invoice.notes) document.moveDown().text(`Notes: ${invoice.notes}`);
  document.end();
}

export const billingController = {
  async couponUsage(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const result = await billingService.getBillingCouponUsage(
        String(req.params.id),
        typeof req.query.salonId === "string" ? req.query.salonId : typeof req.query.branchId === "string" ? req.query.branchId : undefined,
        {
          from: typeof req.query.from === "string" ? req.query.from : undefined,
          to: typeof req.query.to === "string" ? req.query.to : undefined,
          page,
          limit,
        },
        actor(req),
      );
      res.json({ success: true, data: result });
    } catch (error) { next(error); }
  },
  async availableCoupons(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await billingService.getAvailableBillingCoupons({
        customerId: typeof req.query.customerId === "string" ? req.query.customerId : typeof req.body?.customerId === "string" ? req.body.customerId : undefined,
        branchId: typeof req.query.branchId === "string" ? req.query.branchId : typeof req.body?.branchId === "string" ? req.body.branchId : undefined,
        billId: typeof req.query.billId === "string" ? req.query.billId : typeof req.body?.billId === "string" ? req.body.billId : undefined,
        items: Array.isArray(req.body?.items) ? req.body.items : undefined,
      }, actor(req));
      res.json({ success: true, data: result });
    } catch (error) { next(error); }
  },
  async previewInvoice(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const body = req.body ?? {};
      const items = [
        ...(Array.isArray(body.services) ? body.services : []),
        ...(Array.isArray(body.items) ? body.items : []),
      ];
      const couponCode = typeof body.couponCode === "string"
        ? body.couponCode.trim()
        : typeof body.coupon?.code === "string" ? body.coupon.code.trim() : "";
      if (body.couponDiscount !== undefined || body.coupon !== undefined) {
        if (!couponCode) {
          throw { status: 400, code: "COUPON_CODE_REQUIRED", message: "Provide a coupon code; discount amounts are calculated by the server." };
        }
      }
      if (couponCode) {
        const couponItems = items.map((item) => ({
          ...(item.serviceId
            ? { serviceId: item.serviceId }
            : { variantId: item.variantId ?? item.productVariantId ?? (item.itemType === "PRODUCT" ? item.id : undefined) }),
          quantity: item.quantity ?? 1,
          ...(item.discountAmount !== undefined ? { discountAmount: item.discountAmount } : {}),
          ...(item.discountPercent !== undefined ? { discountPercent: item.discountPercent } : {}),
        }));
        const input = couponValidationSchema.parse({
          code: couponCode,
          customerId: body.customerId,
          billId: body.billId,
          bookingId: body.bookingId,
          branchId: body.branchId,
          subtotal: body.subtotal,
          discountAmount: body.discountAmount,
          discountPercent: body.discountPercent,
          discountReason: body.discountReason,
          applyGst: body.applyGst,
          taxType: body.taxType,
          items: couponItems,
        });
        const data = await billingService.validateBillingCoupon(input, actor(req));
        res.json({ success: true, data });
        return;
      }
      if (body.bookingId) {
        const couponItems = items.map((item) => ({
          ...(item.serviceId
            ? { serviceId: item.serviceId }
            : { variantId: item.variantId ?? item.productVariantId ?? (item.itemType === "PRODUCT" ? item.id : undefined) }),
          quantity: item.quantity ?? 1,
          ...(item.discountAmount !== undefined ? { discountAmount: item.discountAmount } : {}),
          ...(item.discountPercent !== undefined ? { discountPercent: item.discountPercent } : {}),
        }));
        const { code: _previewCode, ...input } = couponValidationSchema.parse({
          code: "preview",
          customerId: body.customerId,
          bookingId: body.bookingId,
          branchId: body.branchId,
          subtotal: body.subtotal,
          discountAmount: body.discountAmount,
          discountPercent: body.discountPercent,
          applyGst: body.applyGst,
          taxType: body.taxType,
          items: couponItems,
        });
        const data = await billingService.previewBookingInvoice(input, actor(req));
        res.json({ success: true, data });
        return;
      }
      const result = await billingService.previewBillingTotals({
        branchId: typeof body.branchId === "string" ? body.branchId : undefined,
        items: items.map((item) => ({
          itemType: String(item.itemType ?? item.type).toUpperCase() === "PRODUCT" ? "PRODUCT" : "SERVICE",
          amount: Number(item.amount ?? item.unitPrice ?? item.price ?? 0),
          quantity: Number(item.quantity ?? 1),
          ...(item.discountAmount !== undefined ? { discountAmount: item.discountAmount } : {}),
          ...(item.discountPercent !== undefined ? { discountPercent: Number(item.discountPercent) } : {}),
        })),
        ...(body.discountAmount !== undefined ? { discountAmount: body.discountAmount } : {}),
        ...(body.discountPercent !== undefined ? { discountPercent: Number(body.discountPercent) } : {}),
        ...(typeof body.discountReason === "string" ? { discountReason: body.discountReason } : {}),
        ...(typeof body.applyGst === "boolean" ? { applyGst: body.applyGst } : {}),
        taxType: body.taxType === "IGST" ? "IGST" : "CGST_SGST",
      }, actor(req));
      res.json({ success: true, data: result });
    } catch (error) { next(error); }
  },
  async serviceCatalog(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingCatalogQuerySchema.parse(req.query);
      res.json({ success: true, ...await billingService.searchBillingServices(query, actor(req)) });
    } catch (error) { next(error); }
  },

  async productCatalog(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingCatalogQuerySchema.parse(req.query);
      res.json({ success: true, ...await billingService.searchBillingProducts(query, actor(req)) });
    } catch (error) { next(error); }
  },

  async staffCatalog(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingCatalogQuerySchema.parse(req.query);
      res.json({ success: true, ...await billingService.searchBillingStaff(query, actor(req)) });
    } catch (error) { next(error); }
  },

  async searchBookings(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = bookingSearchQuerySchema.parse(req.query);
      const result = await billingService.searchCompletedBookingsPage(query, actor(req));
      res.json({ success: true, data: result.items, pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  },

  async searchBillingBookings(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = bookingBillingSearchQuerySchema.parse(req.query);
      const data = await billingService.searchBillingBookings(query, actor(req));
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async listBookings(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingBookingsQuerySchema.parse(req.query);
      const result = await billingService.listBillingBookings(query, actor(req));
      res.json({ success: true, data: result.items, pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  },

  async recentBookings(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingBookingsQuerySchema.parse(req.query);
      const result = await billingService.listBillingBookings(query, actor(req));
      res.json({
        success: true,
        data: {
          bookings: result.items.map((booking) => ({
            ...booking,
            paymentStatus: booking.payment.paymentStatus,
            bookingPaymentStatus: booking.payment.paymentStatus,
            invoice: {
              exists: booking.invoiceExists,
              invoiceId: booking.existingInvoiceId,
              invoiceNumber: booking.invoice?.invoiceNumber ?? null,
              status: booking.invoiceStatus,
              paymentStatus: booking.invoice?.paymentStatus ?? null,
            },
          })),
          pagination: result.pagination,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  async validateCoupon(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const input = couponValidationSchema.parse(req.body);
      const data = await billingService.validateBillingCoupon(input, actor(req));
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async listCoupons(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = couponListQuerySchema.parse(req.query);
      const data = await billingService.listBillingCoupons(query, actor(req));
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async getCoupon(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = couponIdParamsSchema.parse(req.params);
      const query = couponScopeQuerySchema.parse(req.query);
      const scopeId = query.branchId ?? query.salonId ?? actor(req).salonId;
      const data = await billingService.getBillingCoupon(id, scopeId, actor(req));
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async createCoupon(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const input = couponManagementSchema.parse(req.body);
      const scope = couponScopeQuerySchema.parse(req.query);
      const scopeId = input.branchId ?? input.salonId ?? scope.branchId ?? scope.salonId ?? actor(req).salonId;
      const data = await billingService.saveBillingCoupon(input, undefined, actor(req), scopeId);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async updateCoupon(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = couponIdParamsSchema.parse(req.params);
      const input = couponManagementSchema.parse(req.body);
      const scope = couponScopeQuerySchema.parse(req.query);
      const scopeId = input.branchId ?? input.salonId ?? scope.branchId ?? scope.salonId ?? actor(req).salonId;
      const data = await billingService.saveBillingCoupon(input, id, actor(req), scopeId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async updateCouponStatus(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = couponIdParamsSchema.parse(req.params);
      const body = couponStatusSchema.parse(req.body);
      const scope = couponScopeQuerySchema.parse(req.query);
      const scopeId = req.body.branchId ?? req.body.salonId ?? scope.branchId ?? scope.salonId ?? actor(req).salonId;
      const data = await billingService.updateBillingCouponStatus(
        id,
        body.isActive ?? body.status === "ACTIVE",
        scopeId,
        actor(req),
      );
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async deleteCoupon(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = couponIdParamsSchema.parse(req.params);
      const scope = couponScopeQuerySchema.parse(req.query);
      const scopeId = scope.branchId ?? scope.salonId ?? actor(req).salonId;
      const data = await billingService.archiveBillingCoupon(id, scopeId, actor(req));
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async pendingBookings(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = pendingBookingsQuerySchema.parse(req.query);
      const result = await billingService.getPendingBookingsForBilling(query, actor(req));
      res.json({ success: true, data: result.items, pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  },

  async searchCustomers(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = customerSearchQuerySchema.parse(req.query);
      const data = await billingService.searchBillingCustomers(query, actor(req));
      res.json({ success: true, message: data.message, data });
    } catch (error) {
      next(error);
    }
  },

  async customerHistory(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { customerId } = customerIdParamsSchema.parse(req.params);
      const query = customerHistoryQuerySchema.parse(req.query);
      const data = await billingService.getCustomerVisits(customerId, actor(req), query, false);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async customerSummary(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { customerId } = customerIdParamsSchema.parse(req.params);
      const query = customerHistoryQuerySchema.parse(req.query);
      const data = await billingService.getCustomerSummary(customerId, actor(req), query);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async customerStatistics(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { customerId } = customerIdParamsSchema.parse(req.params);
      const query = customerHistoryQuerySchema.parse(req.query);
      const summary = await billingService.getCustomerSummary(customerId, actor(req), query);
      res.json({
        success: true,
        data: {
          totalVisits: summary.totalVisits,
          lifetimeSpending: summary.lifetimeSpending,
          averageBillValue: summary.averageBillValue,
          totalBills: summary.totalBills,
          lastVisitDate: summary.lastVisitDate?.toISOString().slice(0, 10) ?? null,
          totalDiscount: summary.totalDiscount,
          totalServicesPurchased: summary.totalServicesPurchased,
          totalProductsPurchased: summary.totalProductsPurchased,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  async initializeCustomerBilling(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { customerId } = customerIdParamsSchema.parse(req.params);
      const query = customerHistoryQuerySchema.parse(req.query);
      const data = await billingService.initializeCustomerBilling(customerId, actor(req), query);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async customerVisits(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { customerId } = customerIdParamsSchema.parse(req.params);
      const query = customerHistoryQuerySchema.parse(req.query);
      const data = await billingService.getCustomerVisits(customerId, actor(req), query);
      res.json({ success: true, data: data.visits, customer: data.customer, pagination: data.pagination });
    } catch (error) {
      next(error);
    }
  },

  async customerBookings(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { customerId } = customerIdParamsSchema.parse(req.params);
      const query = customerBookingsQuerySchema.parse(req.query);
      const data = await billingService.getCustomerBookings(customerId, actor(req), query);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async completedBooking(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { bookingId } = bookingIdParamsSchema.parse(req.params);
      const data = await billingService.getCompletedBookingForBilling(bookingId, actor(req));
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async createInvoice(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const body = createInvoiceSchema.parse(req.body);
      const data = await billingService.generateInvoice(body, actor(req), req.header("Idempotency-Key") ?? undefined);
      res.status(201).json({
        success: true,
        message: "Invoice generated successfully",
        data: hideIdempotencyFields({ ...data, ...invoiceGSTFields(data) }),
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "INVOICE_ALREADY_EXISTS"
        && "existingInvoiceId" in error && typeof error.existingInvoiceId === "string") {
        try {
          const invoice = await billingService.getInvoice(error.existingInvoiceId, actor(req));
          res.status(200).json({
            success: true,
            existingInvoice: true,
            invoiceId: invoice.id,
            message: "An invoice already exists for this booking.",
            data: hideIdempotencyFields({ ...invoice, ...invoiceGSTFields(invoice) }),
          });
          return;
        } catch (invoiceError) {
          next(invoiceError);
          return;
        }
      }
      next(error);
    }
  },

  async listInvoices(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = invoiceListQuerySchema.parse(req.query);
      const data = await billingService.listInvoices(actor(req), query);
      const invoices = data.items.map((invoice) => ({
        ...hideIdempotencyFields(invoice),
        ...invoiceGSTFields(invoice),
        bookingNumber: invoice.booking?.bookingNumber ?? null,
        bookingDate: invoice.booking?.bookingDate ?? null,
        customer: {
          name: invoice.customerName,
          mobile: invoice.customerMobile,
          email: invoice.customerEmail,
          address: invoice.customerAddress,
          gstin: invoice.customerGstin,
          businessName: invoice.customerBusinessName,
          gstAddress: invoice.customerGstAddress,
          gstProfile: invoice.customerGstSnapshot,
        },
        gst: invoice.totalGst,
        paidAmount: invoice.amountPaid,
        balance: invoice.balanceDue,
      }));
      res.json({
        success: true,
        ...(invoices.length ? {} : { message: "No billing records found" }),
        data: { invoices, data: invoices, pagination: data.pagination },
      });
    } catch (error) {
      next(error);
    }
  },

  async dashboard(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingDashboardQuerySchema.parse(req.query);
      const data = await billingService.billingDashboard(actor(req), query);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async getInvoice(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const invoice = await billingService.getInvoice(id, actor(req));
      const data = {
        ...hideIdempotencyFields(invoice),
        ...invoiceGSTFields(invoice),
        bookingNumber: invoice.booking?.bookingNumber ?? null,
        customer: {
          name: invoice.customerName,
          mobile: invoice.customerMobile,
          email: invoice.customerEmail,
          address: invoice.customerAddress,
          gstin: invoice.customerGstin,
          businessName: invoice.customerBusinessName,
          gstAddress: invoice.customerGstAddress,
          gstProfile: invoice.customerGstSnapshot,
        },

        salon: {
          name: invoice.salonName,
          address: invoice.salonAddress,
          phone: invoice.salonPhone,
          email: invoice.salonEmail,
          gstin: invoice.salonGstin,
          logo: invoice.salonLogo,
        },
        gst: invoice.totalGst,
        paidAmount: invoice.amountPaid,
        balance: invoice.balanceDue,
        originalAmount: invoice.originalGrandTotal,
        revisedAmount: invoice.grandTotal,
        items: invoice.items.map((item) => ({
          ...item,
          name: item.serviceName,
          category: item.serviceCategory,
          price: item.unitPrice,
          gst: item.gstAmount,
          imageUrl: item.imageUrl ?? null,
        })),
        cgstAmount: invoice.cgst,
        sgstAmount: invoice.sgst,
        igstAmount: invoice.igst,
        payments: invoice.payments.map((payment) => ({
          ...hideIdempotencyFields(payment),
          paymentDate: payment.completedAt ?? payment.createdAt,
          transactionReference: payment.transactionId,
          referenceNumber: payment.referenceNumber ?? payment.transactionId,
          notes: payment.notes ?? payment.failureReason,
        })),
      };
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async gstConfiguration(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await billingService.getBillingGSTConfiguration(actor(req)) });
    } catch (error) { next(error); }
  },

  async invoiceGST(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const invoice = await billingService.getInvoice(id, actor(req));
      res.json({
        success: true,
        data: {
          ...invoiceGSTFields(invoice),
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          taxMode: invoice.taxMode,
          taxType: invoice.taxType,
          taxPricingMode: invoice.taxPricingMode,
          placeOfSupplyStateCode: invoice.placeOfSupplyStateCode,
          taxCalculationSnapshot: invoice.taxCalculationSnapshot,
          gstSnapshot: invoice.taxCalculationSnapshot,
          taxableAmount: invoice.taxableAmount,
          cgstRate: invoice.cgstRate,
          sgstRate: invoice.sgstRate,
          igstRate: invoice.igstRate,
          cgst: invoice.cgst,
          sgst: invoice.sgst,
          igst: invoice.igst,
          totalGst: invoice.totalGst,
          grandTotal: invoice.grandTotal,
          revisions: invoice.revisions,
        },
      });
    } catch (error) { next(error); }
  },

  async updateInvoiceGST(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = invoiceRevisionSchema.parse(req.body);
      const idempotencyKey = req.header("Idempotency-Key") ?? "";
      const data = await billingService.reviseInvoice(id, actor(req), input, idempotencyKey);
      res.json({
        success: true,
        message: "Invoice GST treatment updated and audited",
        data: {
          invoiceId: data.id,
          gstEnabled: data.taxMode === "GST",
          gstType: data.taxPricingMode,
          gstAmount: data.totalGst,
          totalAmount: data.subtotal,
          discountAmount: Number(data.discount) + Number(data.couponDiscount),
          finalAmount: data.grandTotal,
          gstSnapshot: data.taxCalculationSnapshot,
          taxMode: data.taxMode,
          taxType: data.taxType,
          taxableAmount: data.taxableAmount,
          cgst: data.cgst,
          sgst: data.sgst,
          igst: data.igst,
          totalGst: data.totalGst,
          grandTotal: data.grandTotal,
          revisionNumber: data.revisionNumber,
        },
      });
    } catch (error) { next(error); }
  },

  async upsellServices(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { bookingId } = upsellServicesQuerySchema.parse(req.query);
      res.json({ success: true, data: await billingService.recommendUpsellServices(bookingId, actor(req)) });
    } catch (error) { next(error); }
  },
  async getUpsellRecommendations(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { salonId } = upsellRecommendationsQuerySchema.parse(req.query);
      res.json({ success: true, data: await billingService.getUpsellRecommendations(salonId, actor(req)) });
    } catch (error) { next(error); }
  },

  async setUpsellRecommendations(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const input = upsellRecommendationsSchema.parse(req.body);
      res.json({ success: true, data: await billingService.setUpsellRecommendations(input, actor(req)) });
    } catch (error) { next(error); }
  },

  async addUpsellServices(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = addUpsellServicesSchema.parse(req.body);
      const idempotencyKey = req.header("Idempotency-Key") ?? "";
      const data = await billingService.addUpsellServices(id, actor(req), input, idempotencyKey);
      res.json({ success: true, data });
    } catch (error) { next(error); }
  },

  async addInvoiceServices(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = addInvoiceServicesSchema.parse(req.body);
      const changes = input.items.map(({ serviceId, quantity, staffId }) => ({
        action: "ADD_SERVICE" as const,
        serviceId,
        quantity,
        ...(staffId ? { staffId } : {}),
      }));
      const data = await billingService.reviseInvoice(
        id,
        actor(req),
        { reason: "Services added through invoice service endpoint", changes },
        req.header("Idempotency-Key") ?? "",
      );
      res.json({ success: true, message: "Invoice services added successfully", data });
    } catch (error) { next(error); }
  },

  async addInvoiceProducts(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = addInvoiceProductsSchema.parse(req.body);
      const changes = input.items.map(({ variantId, quantity, staffId }) => ({
        action: "ADD_PRODUCT" as const,
        variantId,
        quantity,
        ...(staffId ? { staffId } : {}),
      }));
      const data = await billingService.reviseInvoice(
        id,
        actor(req),
        { reason: "Products added through invoice product endpoint", changes },
        req.header("Idempotency-Key") ?? "",
      );
      res.json({ success: true, message: "Invoice products added successfully", data });
    } catch (error) { next(error); }
  },

  async removeUpsellService(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id, itemId } = upsellInvoiceItemParamsSchema.parse(req.params);
      const idempotencyKey = req.header("Idempotency-Key") ?? "";
      const data = await billingService.removeUpsellService(id, itemId, actor(req), idempotencyKey);
      res.json({ success: true, data });
    } catch (error) { next(error); }
  },

  async upsellHistory(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = upsellHistoryQuerySchema.parse(req.query);
      res.json({ success: true, data: await billingService.getUpsellHistory(query.invoiceId, actor(req), query.limit) });
    } catch (error) { next(error); }
  },

  async updateInvoice(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = updateInvoiceSchema.parse(req.body);
      const data = await billingService.updateInvoice(id, actor(req), input);
      res.json({ success: true, message: "Invoice updated successfully", data });
    } catch (error) {
      next(error);
    }
  },

  async reviseInvoice(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = invoiceRevisionSchema.parse(req.body);
      const idempotencyKey = req.header("Idempotency-Key") ?? "";
      const data = await billingService.reviseInvoice(id, actor(req), input, idempotencyKey);
      res.json({ success: true, message: "Invoice revision saved successfully", data });
    } catch (error) { next(error); }
  },

  async applyCoupon(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = invoiceApplyCouponSchema.parse(req.body);
      const data = await billingService.reviseInvoice(
        id,
        actor(req),
        { reason: input.reason, changes: [], couponCode: input.code },
        req.header("Idempotency-Key") ?? "",
      );
      res.json({ success: true, message: "Coupon applied to invoice successfully", data });
    } catch (error) {
      next(error);
    }
  },

  async removeCoupon(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = invoiceRemoveCouponSchema.parse(req.body);
      const data = await billingService.reviseInvoice(
        id,
        actor(req),
        { reason: input.reason, changes: [], couponCode: null },
        req.header("Idempotency-Key") ?? "",
      );
      res.json({ success: true, message: "Coupon removed from invoice successfully", data });
    } catch (error) {
      next(error);
    }
  },

  async invoiceRevisions(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const data = await billingService.listInvoiceRevisions(id, actor(req));
      res.json({ success: true, data });
    } catch (error) { next(error); }
  },

  async invoicePdf(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const invoice = await billingService.getInvoice(id, actor(req));
      writeInvoicePdf(invoice, res, next);
    } catch (error) {
      next(error);
    }
  },

  async sharedInvoicePdf(req: Request, res: Response, next: NextFunction) {
    try {
      const { token } = invoiceShareTokenParamsSchema.parse(req.params);
      const invoice = await billingService.getSharedInvoice(token);
      writeInvoicePdf(invoice, res, next);
    } catch (error) {
      next(error);
    }
  },

  async printInvoice(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const invoice = await billingService.getInvoice(id, actor(req));
      const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
      })[char]!);
      const rows = invoice.items.map((item) => `<tr><td>${escape(item.serviceName)}</td><td>${escape(item.itemType)}</td><td>${escape(item.staffName ?? "-")}</td><td>${item.quantity}</td><td>INR ${Number(item.unitPrice).toFixed(2)}</td><td>INR ${Number(item.discountAmount).toFixed(2)}</td><td>${item.taxCategory ? `${Number(item.gstRate).toFixed(2)}% · INR ${Number(item.gstAmount).toFixed(2)}` : "-"}</td><td>INR ${Number(item.finalAmount || Number(item.amount) - Number(item.discountAmount) + Number(item.gstAmount)).toFixed(2)}</td></tr>`).join("");
      const logo = invoice.salonLogo ? `<img alt="Salon logo" src="${escape(invoice.salonLogo)}" style="max-width:120px;max-height:80px">` : "";
      const gstSummary = invoice.taxMode === "GST"
        ? `<p>GSTIN: ${escape(invoice.salonGstin ?? "")} · Prices: GST ${escape(invoice.taxPricingMode.toLowerCase())}${invoice.placeOfSupplyStateCode ? ` · Place of supply state code: ${escape(invoice.placeOfSupplyStateCode)}` : ""}</p>`
        : "";
      const customerGstDetails = [
        invoice.customerGstin ? `Customer GSTIN: ${escape(invoice.customerGstin)}` : "",
        invoice.customerBusinessName ? `Business: ${escape(invoice.customerBusinessName)}` : "",
        invoice.customerGstAddress ? `GST billing address: ${escape(invoice.customerGstAddress)}` : "",
      ].filter(Boolean).join(" · ");
      const taxRows = invoice.taxMode === "GST"
        ? [
          ["Taxable amount", invoice.taxableAmount],
          ...(invoice.items.some((item) => item.taxCategory) ? [
            ["Service subtotal", invoice.serviceTaxableAmount],
            [`Service GST (${Number(invoice.serviceGstRate)}%)`, invoice.serviceGst],
            ["Retail product subtotal", invoice.productTaxableAmount],
            [`Product GST (${Number(invoice.productGstRate)}%)`, invoice.productGst],
          ] : []),
          ["CGST", invoice.cgst],
          ["SGST", invoice.sgst],
          ["IGST", invoice.igst],
          ["Total GST", invoice.totalGst],
        ]
        : [];
      const invoiceHeading = invoice.taxMode === "GST" ? "Tax invoice" : "Invoice";
      const paymentMethods = [...new Set(invoice.payments
        .filter((payment) => payment.status === "COMPLETED")
        .map((payment) => payment.method))].join(", ") || "Not recorded";
      res.type("html").send(`<!doctype html><html><head><meta charset="utf-8"><title>${escape(invoice.invoiceNumber)}</title><style>body{font:14px Arial;margin:40px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px;border-bottom:1px solid #ddd}.totals{margin-left:auto;width:280px}.totals td:last-child{text-align:right}@media print{button{display:none}}</style></head><body><button onclick="window.print()">Print</button>${logo}<h1>${escape(invoice.salonName)}</h1><p>${escape(invoice.salonAddress ?? "")}</p><p>${escape(invoice.salonPhone ?? "")} ${escape(invoice.salonEmail ?? "")}</p>${gstSummary}<h2>${invoiceHeading} ${escape(invoice.invoiceNumber)}</h2><p>Customer: ${escape(invoice.customerName)} · ${escape(invoice.customerMobile)} ${escape(invoice.customerEmail ?? "")}</p>${customerGstDetails ? `<p>${customerGstDetails}</p>` : ""}<table><thead><tr><th>Item</th><th>Type</th><th>Staff</th><th>Qty</th><th>Rate</th><th>Discount</th><th>GST</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table><table class="totals">${[
        ["Subtotal", invoice.subtotal], ["Discount", invoice.discount], [`Coupon (${invoice.couponCode ?? "Coupon"})`, invoice.couponDiscount],
        ...taxRows, ["Grand total", invoice.grandTotal],
        ["Paid", invoice.amountPaid], ["Balance due", invoice.balanceDue],
        ["Payment method", paymentMethods], ["Payment status", invoice.paymentStatus],
      ].map(([label, amount]) => `<tr><td>${escape(String(label))}</td><td>${/^\d+(\.\d+)?$/.test(String(amount)) ? `INR ${Number(amount).toFixed(2)}` : escape(String(amount))}</td></tr>`).join("")}</table></body></html>`);
    } catch (error) {
      next(error);
    }
  },

  async shareInvoiceWhatsApp(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = invoiceWhatsAppShareSchema.parse({
        ...req.body,
        idempotencyKey: req.header("Idempotency-Key") ?? req.body?.idempotencyKey,
      });
      const data = await billingService.shareInvoiceWhatsApp(id, actor(req), input);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async invoiceWhatsAppStatus(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const data = await billingService.invoiceWhatsAppStatus(id, actor(req));
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async addPayment(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = createInvoicePaymentSchema.parse({
        ...req.body,
        idempotencyKey: req.body?.idempotencyKey ?? req.header("Idempotency-Key") ?? undefined,
      });
      const data = await billingService.recordInvoicePayment(id, actor(req), input);
      const invoice = await billingService.getInvoice(id, actor(req));
      res.status(201).json({
        success: true,
        message: "Payment recorded successfully",
        data: {
          ...hideIdempotencyFields(data),
          billId: invoice.id,
          paymentStatus: invoice.paymentStatus,
          totalAmount: Number(invoice.grandTotal),
          paidAmount: Number(invoice.amountPaid),
          remainingAmount: Number(invoice.balanceDue),
          invoice: hideIdempotencyFields(invoice),
        },
      });
    } catch (error) {
      next(error);
    }
  },

  async payments(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const query = invoicePaymentQuerySchema.parse(req.query);
      const data = await billingService.listInvoicePayments(id, actor(req), query.page, query.limit);
      res.json({ success: true, data: data.items.map(hideIdempotencyFields), pagination: data.pagination });
    } catch (error) {
      next(error);
    }
  },

  async refund(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = invoiceRefundSchema.parse(req.body);
      const data = await billingService.refundInvoicePayment(id, actor(req), input);
      res.status(201).json({ success: true, message: "Refund request processed", data });
    } catch (error) {
      next(error);
    }
  },

  async creditNote(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = invoiceIdParamsSchema.parse(req.params);
      const input = invoiceCreditNoteSchema.parse({
        ...req.body,
        idempotencyKey: req.body?.idempotencyKey ?? req.header("Idempotency-Key") ?? undefined,
      });
      const data = await billingService.createInvoiceCreditNote(id, actor(req), input);
      res.status(201).json({ success: true, message: "Credit note issued", data });
    } catch (error) { next(error); }
  },

  async report(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingReportQuerySchema.parse(req.query);
      const data = await billingService.billingSummary(actor(req), query);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async revenue(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingReportQuerySchema.parse(req.query);
      const data = await billingService.billingRevenue(actor(req), query);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async paymentMethods(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingReportQuerySchema.parse(req.query);
      const data = await billingService.billingPaymentMethods(actor(req), query);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  async outstanding(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = billingReportQuerySchema.parse(req.query);
      const data = await billingService.billingOutstanding(actor(req), query);
      res.json({ success: true, data: data.items, pagination: data.pagination });
    } catch (error) {
      next(error);
    }
  },
};
