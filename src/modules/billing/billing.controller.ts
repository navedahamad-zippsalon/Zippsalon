import { NextFunction, Response } from "express";
import PDFDocument from "pdfkit";
import { AuthRequest } from "../../common/middleware/auth.middleware";
import * as billingService from "./billing.service";
import {
  billingReportQuerySchema,
  billingDashboardQuerySchema,
  bookingSearchQuerySchema,
  customerSearchQuerySchema,
  customerHistoryQuerySchema,
  customerIdParamsSchema,
  bookingIdParamsSchema,
  createInvoiceSchema,
  createInvoicePaymentSchema,
  invoiceIdParamsSchema,
  invoiceListQuerySchema,
  invoicePaymentQuerySchema,
  invoiceRefundSchema,
  updateInvoiceSchema,
  addUpsellServicesSchema,
  upsellServicesQuerySchema,
  upsellRecommendationsQuerySchema,
  upsellRecommendationsSchema,
  upsellHistoryQuerySchema,
  upsellInvoiceItemParamsSchema,
  billingCatalogQuerySchema,
  invoiceRevisionSchema,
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

export const billingController = {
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
      const data = await billingService.getCustomerVisits(customerId, actor(req), query);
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
      res.status(201).json({ success: true, message: "Invoice generated successfully", data: hideIdempotencyFields(data) });
    } catch (error) {
      next(error);
    }
  },

  async listInvoices(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = invoiceListQuerySchema.parse(req.query);
      const data = await billingService.listInvoices(actor(req), query);
      const invoices = data.items.map((invoice) => ({
        ...hideIdempotencyFields(invoice),
        bookingNumber: invoice.booking?.bookingNumber ?? null,
        customer: {
          name: invoice.customerName,
          mobile: invoice.customerMobile,
          email: invoice.customerEmail,
          address: invoice.customerAddress,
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
        bookingNumber: invoice.booking?.bookingNumber ?? null,
        customer: {
          name: invoice.customerName,
          mobile: invoice.customerMobile,
          email: invoice.customerEmail,
          address: invoice.customerAddress,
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
          imageUrl: item.imageUrl ?? null,
        })),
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
      const filename = `${invoice.invoiceNumber.replace(/[^A-Z0-9-]/gi, "")}.pdf`;
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      const document = new PDFDocument({ size: "A4", margin: 48 });
      document.on("error", next);
      document.pipe(res);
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
      if (invoice.branchName) document.text(`Branch: ${invoice.branchName}`);
      if (invoice.salonPhone) document.text(`Salon contact: ${invoice.salonPhone}`);
      if (invoice.salonEmail) document.text(`Salon email: ${invoice.salonEmail}`);
      if (invoice.taxMode === "GST" && invoice.salonGstin) document.text(`GSTIN: ${invoice.salonGstin}`);
      document.moveDown();
      document.font("Helvetica-Bold").text("Item", 48, document.y, { continued: true, width: 220 });
      document.text("Qty", 280, document.y, { continued: true, width: 45, align: "right" });
      document.text("Rate (INR)", 335, document.y, { continued: true, width: 80, align: "right" });
      document.text("Amount (INR)", 425, document.y, { width: 120, align: "right" });
      document.font("Helvetica");
      for (const item of invoice.items) {
        const rowY = document.y + 5;
        document.text(item.serviceName, 48, rowY, { width: 220 });
        document.text(String(item.quantity), 280, rowY, { width: 45, align: "right" });
        document.text(Number(item.unitPrice).toFixed(2), 335, rowY, { width: 80, align: "right" });
        document.text(Number(item.amount).toFixed(2), 425, rowY, { width: 120, align: "right" });
        document.moveDown(0.5);
      }
      document.moveDown();
      const totals = [
        ["Subtotal", invoice.subtotal],
        ["Discount", invoice.discount],
        ["Coupon discount", invoice.couponDiscount],
        ...(invoice.taxMode === "GST"
          ? [["Taxable amount", invoice.taxableAmount], ["CGST", invoice.cgst], ["SGST", invoice.sgst], ["IGST", invoice.igst]]
          : []),
        ["Grand total", invoice.grandTotal],
        ["Amount paid", invoice.amountPaid],
        ["Balance due", invoice.balanceDue],
      ];
      for (const [label, amount] of totals) {
        document.text(String(label), 335, document.y, { continued: true, width: 90 });
        document.text(`INR ${Number(amount).toFixed(2)}`, { align: "right" });
      }
      if (invoice.notes) document.moveDown().text(`Notes: ${invoice.notes}`);
      document.end();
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
      const rows = invoice.items.map((item) => `<tr><td>${escape(item.serviceName)}</td><td>${escape(item.itemType)}</td><td>${item.quantity}</td><td>INR ${Number(item.unitPrice).toFixed(2)}</td><td>INR ${Number(item.amount).toFixed(2)}</td></tr>`).join("");
      const logo = invoice.salonLogo ? `<img alt="Salon logo" src="${escape(invoice.salonLogo)}" style="max-width:120px;max-height:80px">` : "";
      const gstSummary = invoice.taxMode === "GST"
        ? `<p>GSTIN: ${escape(invoice.salonGstin ?? "")}</p>`
        : "";
      const taxRows = invoice.taxMode === "GST"
        ? [["Taxable amount", invoice.taxableAmount], ["CGST", invoice.cgst], ["SGST", invoice.sgst], ["IGST", invoice.igst], ["Total GST", invoice.totalGst]]
        : [];
      const invoiceHeading = invoice.taxMode === "GST" ? "Tax invoice" : "Invoice";
      res.type("html").send(`<!doctype html><html><head><meta charset="utf-8"><title>${escape(invoice.invoiceNumber)}</title><style>body{font:14px Arial;margin:40px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px;border-bottom:1px solid #ddd}.totals{margin-left:auto;width:280px}.totals td:last-child{text-align:right}@media print{button{display:none}}</style></head><body><button onclick="window.print()">Print</button>${logo}<h1>${escape(invoice.salonName)}</h1><p>${escape(invoice.salonAddress ?? "")}</p><p>${escape(invoice.salonPhone ?? "")} ${escape(invoice.salonEmail ?? "")}</p>${gstSummary}<h2>${invoiceHeading} ${escape(invoice.invoiceNumber)}</h2><p>Customer: ${escape(invoice.customerName)} · ${escape(invoice.customerMobile)} ${escape(invoice.customerEmail ?? "")}</p><table><thead><tr><th>Item</th><th>Type</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><table class="totals">${[
        ["Subtotal", invoice.subtotal], ["Discount", invoice.discount], ["Coupon discount", invoice.couponDiscount],
        ...taxRows, ["Grand total", invoice.grandTotal],
        ["Paid", invoice.amountPaid], ["Balance due", invoice.balanceDue],
      ].map(([label, amount]) => `<tr><td>${label}</td><td>INR ${Number(amount).toFixed(2)}</td></tr>`).join("")}</table></body></html>`);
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
        data: { ...hideIdempotencyFields(data), invoice: hideIdempotencyFields(invoice) },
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
