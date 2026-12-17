import { prisma } from "../../infrastructure/database/prisma";
import { BookingSource, Prisma } from "@prisma/client";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { getEffectivePermissions } from "../rbac/rbac.service";
import {
  gstCalculateSchema,
  gstConfigCreateSchema,
  gstConfigUpdateSchema,
  gstRateCreateSchema,
  gstRateUpdateSchema,
  updateGSTConfigSchema,
} from "../../validators/gst";
import { calculateInvoiceTotals, calculateItemizedInvoiceTotals, resolveConfiguredCategoryGstRates } from "../billing/billing-calculation";

type GSTActor = { userId: string; roles: string[]; salonId?: string };
type GSTConfigInput = ReturnType<typeof updateGSTConfigSchema.parse>;
type GSTConfigCreateInput = ReturnType<typeof gstConfigCreateSchema.parse>;
type GSTConfigUpdateInput = ReturnType<typeof gstConfigUpdateSchema.parse>;
type GSTRateCreateInput = ReturnType<typeof gstRateCreateSchema.parse>;
type GSTRateUpdateInput = ReturnType<typeof gstRateUpdateSchema.parse>;

const isAdmin = (roles: string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");

const DEFAULT_GST_RATES = { SERVICE: 0, PRODUCT: 0 } as const;

async function assertGSTConfigAccess(salonId: string, actor: GSTActor, permission?: string) {
  if (isAdmin(actor.roles)) return;
  if (!await hasSalonPermission(salonId, actor.userId, actor.roles)) {
    throw { status: 403, code: "SALON_ACCESS_DENIED", message: "You do not have access to this salon's GST configuration." };
  }
  if (permission) {
    const permissions = await getEffectivePermissions(actor.userId, salonId);
    if (!permissions.includes(permission)) {
      throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to manage this salon's GST configuration." };
    }
  }
}

function configResponse(config: Awaited<ReturnType<typeof loadGSTConfig>>) {
  if (!config) return null;
  const { salon, ...settings } = config;
  return {
    ...settings,
    gstEnabled: settings.isEnabled,
    gstName: settings.gstName,
    gstNumber: settings.gstin,
    gstPercentage: settings.gstPercentage === null ? null : Number(settings.gstPercentage),
    gstType: settings.pricingMode,
    applyToServices: settings.applyToServices,
    applyToProducts: settings.applyToProducts,
    isGstRegistered: Boolean(settings.gstin),
    stateCode: settings.placeOfSupplyStateCode ?? settings.gstin?.slice(0, 2) ?? null,
    rates: salon.gstRates.map((rate) => ({ ...rate, gstRate: Number(rate.gstRate) })),
  };
}

async function loadGSTConfig(salonId: string) {
  return prisma.gSTConfiguration.findUnique({
    where: { salonId },
    include: { salon: { include: { gstRates: { orderBy: { category: "asc" } } } } },
  });
}

const gstService = {
  async resolveSettingsSalonId(actor: GSTActor, requestedSalonId?: string) {
    if (requestedSalonId) {
      const requested = await prisma.salon.findUnique({
        where: { id: requestedSalonId },
        select: { id: true, parentId: true },
      });
      if (!requested) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
      return requested.parentId ?? requested.id;
    }

    if (actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN")) {
      throw { status: 400, code: "SALON_CONTEXT_REQUIRED", message: "Select a salon to manage its GST settings." };
    }
    if (actor.roles.includes("VENDOR")) {
      const salons = await prisma.salon.findMany({
        where: actor.salonId
          ? {
            id: actor.salonId,
            OR: [{ ownerId: actor.userId }, { parent: { ownerId: actor.userId } }],
          }
          : { ownerId: actor.userId, parentId: null, isActive: true },
        select: { id: true, parentId: true, isActive: true },
        take: 2,
      });
      if (salons.length === 0 || !salons[0].isActive) {
        throw { status: 404, code: "SALON_NOT_FOUND", message: "No active salon is available in this account." };
      }
      if (salons.length > 1) {
        throw { status: 400, code: "SALON_CONTEXT_REQUIRED", message: "Select a salon to manage its GST settings." };
      }
      return salons[0].parentId ?? salons[0].id;
    }
    throw { status: 403, code: "SALON_ACCESS_DENIED", message: "Only salon owners can manage these GST settings." };
  },

  /**
   * Get or create GST configuration for a salon
   */
  async getOrCreateGSTConfig(salonId: string, actor?: GSTActor) {
    if (actor) await assertGSTConfigAccess(salonId, actor, "gst.view");
    const salon = await prisma.salon.findUnique({ where: { id: salonId }, select: { name: true } });
    if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
    await prisma.$transaction(async (tx) => {
      await tx.gSTConfiguration.upsert({
        where: { salonId },
        create: {
          salonId,
          businessName: salon.name,
          gstPercentage: new Prisma.Decimal(0),
          applyToServices: true,
          applyToProducts: true,
          cgstRate: 0,
          sgstRate: 0,
          igstRate: 0,
          isActive: false,
          isEnabled: false,
        },
        update: {},
      });
      for (const [category, gstRate] of Object.entries(DEFAULT_GST_RATES) as Array<["SERVICE" | "PRODUCT", number]>) {
        await tx.salonGSTRate.upsert({
          where: { salonId_category: { salonId, category } },
          create: { salonId, category, gstRate, isActive: true },
          update: {},
        });
      }
    });
    return configResponse(await loadGSTConfig(salonId));
  },

  /**
   * Get GST configuration for a salon
   */
  async getGSTConfig(salonId: string, actor?: GSTActor) {
    if (actor) await assertGSTConfigAccess(salonId, actor, "gst.view");
    return configResponse(await loadGSTConfig(salonId));
  },

  /**
   * Update GST configuration
   */
  async updateGSTConfig(salonId: string, payload: GSTConfigInput, actor?: GSTActor) {
    if (!actor) {
      const { gstin, placeOfSupplyStateCode, pricingMode, cgstRate, sgstRate, igstRate, isActive } = payload;
      const salon = await prisma.salon.findUnique({ where: { id: salonId }, select: { name: true } });
      if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
      await prisma.$transaction(async (tx) => {
        await tx.gSTConfiguration.upsert({
          where: { salonId },
          create: {
            salonId,
            businessName: salon.name,
            gstPercentage: new Prisma.Decimal(0),
            applyToServices: true,
            applyToProducts: true,
            gstin,
            placeOfSupplyStateCode,
            pricingMode,
            cgstRate: cgstRate ?? 0,
            sgstRate: sgstRate ?? 0,
            igstRate: igstRate ?? 0,
            isActive: isActive ?? false,
            isEnabled: isActive ?? false,
          },
          update: {
            ...(gstin !== undefined && { gstin }),
            ...(placeOfSupplyStateCode !== undefined && { placeOfSupplyStateCode }),
            ...(pricingMode !== undefined && { pricingMode }),
            ...(cgstRate !== undefined && { cgstRate }),
            ...(sgstRate !== undefined && { sgstRate }),
            ...(igstRate !== undefined && { igstRate }),
            ...(isActive !== undefined && { isActive, isEnabled: isActive }),
          },
        });
        for (const [category, gstRate] of Object.entries(DEFAULT_GST_RATES) as Array<["SERVICE" | "PRODUCT", number]>) {
          await tx.salonGSTRate.upsert({
            where: { salonId_category: { salonId, category } },
            create: { salonId, category, gstRate, isActive: true },
            update: {},
          });
        }
      });
      return configResponse(await loadGSTConfig(salonId));
    }
    return this.saveSalonGSTConfig(salonId, payload, actor);
  },

  async saveSalonGSTConfig(salonId: string, payload: GSTConfigCreateInput | GSTConfigUpdateInput, actor: GSTActor) {
    await assertGSTConfigAccess(salonId, actor, "gst.settings.manage");
    const salon = await prisma.salon.findUnique({ where: { id: salonId }, select: { name: true } });
    if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
    const gstin = payload.gstNumber !== undefined ? payload.gstNumber : payload.gstin;
    const pricingMode = payload.gstType ?? payload.pricingMode;
    const isEnabled = payload.gstEnabled ?? payload.isEnabled;
    const configValues = {
      ...(payload.gstName !== undefined && { gstName: payload.gstName }),
      ...(payload.gstPercentage !== undefined && { gstPercentage: new Prisma.Decimal(String(payload.gstPercentage)) }),
      ...(payload.applyToServices !== undefined && { applyToServices: payload.applyToServices }),
      ...(payload.applyToProducts !== undefined && { applyToProducts: payload.applyToProducts }),
      ...(payload.businessName !== undefined && { businessName: payload.businessName }),
      ...(payload.businessAddress !== undefined && { businessAddress: payload.businessAddress }),
      ...(payload.businessState !== undefined && { businessState: payload.businessState }),
      ...(gstin !== undefined && { gstin }),
      ...(payload.placeOfSupplyStateCode !== undefined && { placeOfSupplyStateCode: payload.placeOfSupplyStateCode }),
      ...(pricingMode !== undefined && { pricingMode }),
      ...(isEnabled !== undefined && { isEnabled, isActive: isEnabled }),
    };
    await prisma.$transaction(async (tx) => {
      await tx.gSTConfiguration.upsert({
        where: { salonId },
        create: {
          salonId,
          businessName: payload.businessName ?? salon.name,
          businessAddress: payload.businessAddress ?? null,
          businessState: payload.businessState ?? null,
          gstName: payload.gstName ?? null,
          gstPercentage: new Prisma.Decimal(String(payload.gstPercentage ?? 0)),
          applyToServices: payload.applyToServices ?? true,
          applyToProducts: payload.applyToProducts ?? true,
          gstin: gstin ?? null,
          placeOfSupplyStateCode: payload.placeOfSupplyStateCode ?? null,
          pricingMode: pricingMode ?? "EXCLUSIVE",
          isEnabled: isEnabled ?? false,
          isActive: isEnabled ?? false,
          cgstRate: 0,
          sgstRate: 0,
          igstRate: 0,
        },
        update: configValues,
      });
      for (const [category, gstRate] of Object.entries(DEFAULT_GST_RATES) as Array<["SERVICE" | "PRODUCT", number]>) {
        await tx.salonGSTRate.upsert({
          where: { salonId_category: { salonId, category } },
          create: { salonId, category, gstRate, isActive: true },
          update: {},
        });
      }
    });
    return configResponse(await loadGSTConfig(salonId));
  },

  async toggleSalonGSTConfig(salonId: string, isEnabled: boolean, actor: GSTActor) {
    await assertGSTConfigAccess(salonId, actor, "gst.settings.manage");
    await this.getOrCreateGSTConfig(salonId);
    const config = await prisma.gSTConfiguration.update({
      where: { salonId },
      data: { isEnabled, isActive: isEnabled },
    });
    return configResponse(await loadGSTConfig(config.salonId));
  },

  async listGSTRates(salonId: string, actor: GSTActor) {
    await assertGSTConfigAccess(salonId, actor);
    await this.getOrCreateGSTConfig(salonId);
    return (await prisma.salonGSTRate.findMany({
      where: { salonId },
      orderBy: { category: "asc" },
    })).map((rate) => ({ ...rate, gstRate: Number(rate.gstRate) }));
  },

  async createGSTRate(payload: GSTRateCreateInput, actor: GSTActor) {
    await assertGSTConfigAccess(payload.salonId, actor, "gst.create");
    await this.getOrCreateGSTConfig(payload.salonId);
    const rate = await prisma.$transaction(async (tx) => {
      const saved = await tx.salonGSTRate.upsert({
        where: { salonId_category: { salonId: payload.salonId, category: payload.category } },
        create: {
          salonId: payload.salonId,
          category: payload.category,
          gstRate: payload.gstRate,
          isActive: payload.isActive ?? true,
        },
        update: { gstRate: payload.gstRate, ...(payload.isActive !== undefined && { isActive: payload.isActive }) },
      });
      await tx.gSTConfiguration.update({ where: { salonId: payload.salonId }, data: { gstPercentage: null } });
      return saved;
    });
    return { ...rate, gstRate: Number(rate.gstRate) };
  },

  async updateGSTRate(rateId: string, payload: GSTRateUpdateInput, actor: GSTActor) {
    await assertGSTConfigAccess(payload.salonId, actor, "gst.edit");
    const existing = await prisma.salonGSTRate.findFirst({ where: { id: rateId, salonId: payload.salonId } });
    if (!existing) throw { status: 404, code: "GST_RATE_NOT_FOUND", message: "GST rate not found for this salon." };
    const rate = await prisma.$transaction(async (tx) => {
      const saved = await tx.salonGSTRate.update({
        where: { id: rateId },
        data: {
          ...(payload.category !== undefined && { category: payload.category }),
          ...(payload.gstRate !== undefined && { gstRate: payload.gstRate }),
          ...(payload.isActive !== undefined && { isActive: payload.isActive }),
        },
      });
      await tx.gSTConfiguration.update({ where: { salonId: payload.salonId }, data: { gstPercentage: null } });
      return saved;
    });
    return { ...rate, gstRate: Number(rate.gstRate) };
  },

  async deactivateGSTRate(rateId: string, salonId: string, actor: GSTActor) {
    await assertGSTConfigAccess(salonId, actor, "gst.delete");
    const existing = await prisma.salonGSTRate.findFirst({ where: { id: rateId, salonId } });
    if (!existing) throw { status: 404, code: "GST_RATE_NOT_FOUND", message: "GST rate not found for this salon." };
    const rate = await prisma.$transaction(async (tx) => {
      const saved = await tx.salonGSTRate.update({ where: { id: rateId }, data: { isActive: false } });
      await tx.gSTConfiguration.update({ where: { salonId }, data: { gstPercentage: null } });
      return saved;
    });
    return { ...rate, gstRate: Number(rate.gstRate) };
  },

  async calculateConfiguredGST(payload: ReturnType<typeof gstCalculateSchema.parse>, actor: GSTActor) {
    const config = await this.getOrCreateGSTConfig(payload.salonId, actor);
    const applyGst = payload.applyGst ?? Boolean(config?.isEnabled);
    const { serviceGstRate: serviceRate, productGstRate: productRate } =
      resolveConfiguredCategoryGstRates(config, applyGst);
    const registeredState = config?.gstin?.slice(0, 2);
    const supplyState = config?.placeOfSupplyStateCode ?? registeredState;
    const taxType = registeredState && supplyState
      ? registeredState === supplyState ? "CGST_SGST" : "IGST"
      : payload.taxType ?? "CGST_SGST";
    if (payload.taxType && (registeredState && supplyState) && payload.taxType !== taxType) {
      throw { status: 422, code: "GST_TAX_TYPE_MISMATCH", message: "The requested GST type does not match the configured place of supply." };
    }
    const lineItems = payload.items.map((item) => ({
      itemType: item.category,
      amountCents: Math.round(item.amount * 100),
      lineDiscountCents: Math.round((item.discountAmount ?? 0) * 100),
    }));
    const discountCents = Math.round(payload.discountAmount * 100);
    const couponDiscountCents = Math.round(payload.couponDiscountAmount * 100);
    const totals = calculateItemizedInvoiceTotals({
      items: lineItems,
      discountCents,
      couponDiscountCents,
      serviceGstRate: serviceRate,
      productGstRate: productRate,
      taxType,
      pricingMode: config?.pricingMode === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE",
    });
    return {
      gstEnabled: applyGst,
      registrationType: config?.isGstRegistered ? "REGISTERED" : "UNREGISTERED",
      taxType,
      serviceGstRate: Number(totals.serviceGstRate),
      productGstRate: Number(totals.productGstRate),
      serviceTaxableAmount: Number(totals.serviceTaxableAmount),
      productTaxableAmount: Number(totals.productTaxableAmount),
      serviceGst: Number(totals.serviceGst),
      productGst: Number(totals.productGst),
      ...Object.fromEntries(["taxableAmount", "cgst", "sgst", "igst", "totalGst", "grandTotal"].map((key) => [
        key,
        Number(totals[key as keyof typeof totals]),
      ])),
      items: totals.items.map((item) => ({
        ...item,
        gstRate: Number(item.gstRate),
        taxableAmount: Number(item.taxableAmount),
        gstAmount: Number(item.gstAmount),
        cgstAmount: Number(item.cgstAmount),
        sgstAmount: Number(item.sgstAmount),
        igstAmount: Number(item.igstAmount),
        finalAmount: Number(item.finalAmount),
      })),
    };
  },

  /**
   * Calculate GST for a booking
   */
  calculateGST(
    amount: number,
    cgstRate: number,
    sgstRate: number,
    igstRate: number,
    taxType: "CGST_SGST" | "IGST" = "CGST_SGST"
  ) {
    const cgstAmount = taxType === "CGST_SGST" ? (amount * cgstRate) / 100 : 0;
    const sgstAmount = taxType === "CGST_SGST" ? (amount * sgstRate) / 100 : 0;
    const igstAmount = taxType === "IGST" ? (amount * igstRate) / 100 : 0;

    return {
      cgstAmount: Math.round(cgstAmount * 100) / 100,
      sgstAmount: Math.round(sgstAmount * 100) / 100,
      igstAmount: Math.round(igstAmount * 100) / 100,
      totalTax: Math.round((cgstAmount + sgstAmount + igstAmount) * 100) / 100,
    };
  },

  /**
   * Apply GST to booking amount
   */
  applyGSTToBooking(
    totalAmount: number,
    discount: number,
    cgstRate: number,
    sgstRate: number,
    igstRate: number,
    taxType: "CGST_SGST" | "IGST" = "CGST_SGST",
    isActive = true,
    pricingMode: "INCLUSIVE" | "EXCLUSIVE" = "EXCLUSIVE",
    gstin?: string | null,
    placeOfSupplyStateCode?: string | null,
  ) {
    const subtotalCents = Math.round(totalAmount * 100);
    const discountCents = Math.round(subtotalCents * discount / 100);
    const registrationStateCode = gstin?.match(/^\d{2}/)?.[0];
    const supplyStateCode = placeOfSupplyStateCode ?? registrationStateCode;
    const effectiveTaxType: "CGST_SGST" | "IGST" =
      isActive && registrationStateCode && supplyStateCode
        ? registrationStateCode === supplyStateCode ? "CGST_SGST" : "IGST"
        : taxType;
    const totals = calculateInvoiceTotals({
      subtotalCents,
      discountCents,
      couponDiscountCents: 0,
      cgstRate: isActive ? cgstRate : 0,
      sgstRate: isActive ? sgstRate : 0,
      igstRate: isActive ? igstRate : 0,
      taxType: effectiveTaxType,
      pricingMode: isActive ? pricingMode : "EXCLUSIVE",
    });

    return {
      taxableAmount: Number(totals.taxableAmount),
      discountAmount: Number((discountCents / 100).toFixed(2)),
      cgstAmount: Number(totals.cgst),
      sgstAmount: Number(totals.sgst),
      igstAmount: Number(totals.igst),
      totalTaxAmount: Number(totals.totalGst),
      finalAmount: Number(totals.grandTotal),
    };
  },

  /**
   * Get booking with GST details
   */
  async getBookingWithGST(bookingId: string) {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            countryCode: true,
          },
        },
        staff: {
          include: { user: { select: { firstName: true, lastName: true } } },
        },
        services: {
          include: {
            service: true,
            combo: true,
          },
        },
        payments: true,
        salon: {
          select: {
            id: true,
            name: true,
            address: true,
            contacts: true,
          },
        },
        gstConfig: true,
      },
    });

    if (!booking) {
      throw { status: 404, message: "Booking not found" };
    }

    return {
      ...booking,
      gstSummary: {
        baseAmount: booking.totalAmount,
        discount: booking.discountAmount,
        taxableAmount: booking.taxableAmount,
        cgst: {
          rate: booking.gstConfig?.cgstRate || 0,
          amount: booking.cgstAmount,
        },
        sgst: {
          rate: booking.gstConfig?.sgstRate || 0,
          amount: booking.sgstAmount,
        },
        igst: {
          rate: booking.gstConfig?.igstRate || 0,
          amount: booking.igstAmount,
        },
        totalTax: booking.totalTaxAmount,
        finalAmount: booking.finalAmount,
        amountPaid: booking.totalPaid,
        amountDue: booking.finalAmount - booking.totalPaid,
      },
    };
  },

  async getBookingInvoice(bookingId: string) {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        bookingDate: true,
        status: true,
        bookingSource: true,
        medium: true,
        totalAmount: true,
        discount: true,
        discountAmount: true,
        taxableAmount: true,
        cgstAmount: true,
        sgstAmount: true,
        igstAmount: true,
        totalTaxAmount: true,
        finalAmount: true,
        totalPaid: true,
        createdAt: true,
        customer: {
          select: { firstName: true, lastName: true, email: true, phone: true, countryCode: true },
        },
        staff: {
          select: { user: { select: { firstName: true, lastName: true } } },
        },
        services: {
          select: {
            name: true,
            price: true,
            quantity: true,
            service: { select: { category: { select: { name: true } } } },
            combo: { select: { name: true } },
          },
        },
        payments: {
          select: {
            amount: true,
            method: true,
            status: true,
            transactionId: true,
            completedAt: true,
            createdAt: true,
            refunds: { select: { amount: true, currency: true, status: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        salon: {
          select: {
            name: true,
            address: {
              select: { line1: true, line2: true, city: true, state: true, country: true, pincode: true },
            },
            contacts: {
              select: { phone: true, countryCode: true, email: true },
              orderBy: { isPrimary: "desc" },
              take: 1,
            },
            images: { select: { url: true }, take: 1 },
          },
        },
        branch: { select: { name: true } },
        coupon: { select: { code: true, title: true } },
        couponRedemptions: { select: { amount: true } },
        gstConfig: { select: { cgstRate: true, sgstRate: true, igstRate: true } },
      },
    });

    if (!booking) throw { status: 404, message: "Booking not found" };

    const invoiceNumber = `INV-${booking.id.slice(0, 8).toUpperCase()}`;
    const contact = booking.salon.contacts[0];
    const staffName = booking.staff
      ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim()
      : null;
    const services = booking.services.map((item) => ({
      name: item.name,
      category: item.service?.category?.name ?? null,
      itemType: item.combo ? "COMBO" : "SERVICE",
      staffName,
      quantity: item.quantity,
      unitPrice: item.price,
      discount: 0,
      tax: 0,
      amount: item.price * item.quantity,
    }));
    const paymentDetails = booking.payments.map((payment) => ({
      method: payment.method,
      amount: payment.amount,
      status: payment.status,
      transactionId: payment.transactionId,
      date: payment.completedAt ?? payment.createdAt,
      refunds: payment.refunds
        .filter((refund) => refund.status === "PROCESSED")
        .map((refund) => ({ amount: Number(refund.amount), currency: refund.currency })),
    }));
    const refundAmount = paymentDetails.reduce(
      (total, payment) => total + payment.refunds.reduce((sum, refund) => sum + refund.amount, 0),
      0,
    );
    const couponDiscount = booking.coupon
      ? booking.couponRedemptions.reduce((total, redemption) => total + redemption.amount, 0) || booking.discountAmount
      : 0;
    const hasRefundedPayment = booking.payments.some((payment) => payment.status === "REFUNDED");
    const hasCompletedPayment = booking.payments.some((payment) => payment.status === "COMPLETED");
    const address = booking.salon.address;

    return {
      invoiceNumber,
      bookingReference: invoiceNumber.replace(/^INV-/, "BK-"),
      invoiceDate: booking.createdAt,
      bookingDate: booking.bookingDate,
      bookingTime: booking.bookingDate,
      invoiceStatus: booking.status,
      bookingSource: booking.bookingSource ?? (booking.medium === "APP" ? BookingSource.APP : null),
      salon: {
        name: booking.salon.name,
        logo: booking.salon.images[0]?.url ?? null,
        address,
        contacts: booking.salon.contacts,
        phone: contact ? `${contact.countryCode}${contact.phone}` : null,
        email: contact?.email ?? null,
      },
      branch: booking.branch?.name ?? null,
      customer: {
        name: `${booking.customer.firstName} ${booking.customer.lastName ?? ""}`.trim(),
        firstName: booking.customer.firstName,
        lastName: booking.customer.lastName,
        email: booking.customer.email,
        phone: `${booking.customer.countryCode}${booking.customer.phone}`,
        address: null,
      },
      staff: staffName ? { name: staffName } : null,
      services,
      summary: {
        subtotal: booking.totalAmount,
        discount: booking.discountAmount,
        discountPercent: booking.discount,
        manualDiscount: Math.max(booking.discountAmount - couponDiscount, 0),
        manualDiscountPercent: couponDiscount ? 0 : booking.discount,
        couponDiscount,
        coupon: booking.coupon ? { code: booking.coupon.code, title: booking.coupon.title } : null,
        taxableAmount: booking.taxableAmount,
        cgst: { rate: booking.gstConfig?.cgstRate ?? 0, amount: booking.cgstAmount },
        sgst: { rate: booking.gstConfig?.sgstRate ?? 0, amount: booking.sgstAmount },
        igst: { rate: booking.gstConfig?.igstRate ?? 0, amount: booking.igstAmount },
        totalTax: booking.totalTaxAmount,
        otherCharges: 0,
        finalAmount: booking.finalAmount,
        amountPaid: booking.totalPaid,
        amountDue: Math.max(booking.finalAmount - booking.totalPaid, 0),
        refundAmount,
      },
      payment: {
        status: hasRefundedPayment
          ? hasCompletedPayment ? "PARTIALLY_REFUNDED" : "REFUNDED"
          : hasCompletedPayment
            ? booking.totalPaid >= booking.finalAmount ? "PAID" : "PARTIALLY_PAID"
            : booking.payments[0]?.status ?? "PENDING",
        method: booking.payments.map((payment) => payment.method).filter((method, index, values) => values.indexOf(method) === index).join(", ") || null,
        transactionId: booking.payments.find((payment) => payment.transactionId)?.transactionId ?? null,
        paymentDetails,
        amountPaid: booking.totalPaid,
        amountDue: Math.max(booking.finalAmount - booking.totalPaid, 0),
      },
    };
  },
};

export { gstService };
