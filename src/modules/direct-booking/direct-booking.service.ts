import crypto from "crypto";
import { BillingPaymentMode, BookingMedium, BookingStatus, PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { acquireLock, releaseLock } from "../../infrastructure/redis/cache";
import { createClient as createRazorpayClient } from "../payment-gateway/razorpay.service";
import { gstService } from "../gst/gst.service";
import { hasFeature, subscriptionMenuIds } from "../subscription/subscription.service";
import { isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import { publicConfiguration } from "../payment-gateway/razorpay.service";
import { decrypt } from "../whatsapp/utils/encryption";
import { MetaWhatsAppProvider } from "../whatsapp/providers/meta-whatsapp.provider";
import { findSalonCustomerByMobile, resolveSalonCustomer } from "../customer/customer.service";

type Actor = { userId: string; roles: string[] };

const fail = (status: number, code: string, message: string): never => {
  throw { status, code, message };
};

const normalizeMobile = (mobile: string) => mobile.replace(/[\s()-]/g, "").replace(/^\+/, "");

const generateSlug = (name: string) => {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 55) || "salon";
  return `${base}-${crypto.randomBytes(4).toString("hex")}`;
};

const dobFromAge = (age?: number) => age ? new Date(`${new Date().getUTCFullYear() - age}-01-01T00:00:00.000Z`) : undefined;
const fullName = (user: { firstName: string; lastName: string | null }) => `${user.firstName} ${user.lastName ?? ""}`.trim();

async function assertVendorSalon(actor: Actor, salonId: string) {
  const admin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
  const salon = await prisma.salon.findUnique({ where: { id: salonId }, select: { id: true, name: true, parentId: true, ownerId: true, isActive: true } });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found" };
  if (!admin && actor.roles.includes("VENDOR") && salon.ownerId !== actor.userId) {
    fail(403, "SALON_ACCESS_DENIED", "You do not have access to this salon.");
  }
  if (!admin && !actor.roles.includes("VENDOR")) {
    fail(403, "DIRECT_BOOKING_ACCESS_DENIED", "Only authorized vendor users can configure direct booking.");
  }
  return salon;
}

async function resolvePublicLink(slug: string) {
  const link = await prisma.salonBookingLink.findUnique({
    where: { slug },
    include: {
      salon: { include: { address: true, images: true, contacts: true, branches: { where: { isActive: true }, include: { address: true, images: true, contacts: true } } } },
      branch: { include: { address: true, images: true, contacts: true } },
    },
  });
  if (!link) throw { status: 404, code: "BOOKING_LINK_INACTIVE", message: "This booking link is inactive or unavailable." };
  if (!link.isActive || !link.salon.isActive) throw { status: 404, code: "BOOKING_LINK_INACTIVE", message: "This booking link is inactive or unavailable." };
  if (link.salon.parentId) fail(404, "INVALID_BOOKING_LINK", "This booking link must point to a main salon.");
  if (link.branchId && (!link.branch || link.branch.parentId !== link.salonId || !link.branch.isActive)) {
    fail(404, "BOOKING_BRANCH_INACTIVE", "The linked branch is inactive or unavailable.");
  }
  const [bookingFeatureEnabled, enabledMenuIds] = await Promise.all([
    hasFeature(link.salon.ownerId, "booking_management"),
    subscriptionMenuIds(link.salon.ownerId, "VENDOR"),
  ]);
  if (!bookingFeatureEnabled) {
    throw { status: 403, code: "MODULE_DISABLED", message: "This module is not enabled for your salon.", module: "booking_management" };
  }
  if (Array.isArray(enabledMenuIds)) {
    const bookingMenu = await prisma.menu.findFirst({
      where: { path: "/bookings", parentId: null },
      select: { id: true },
    });
    if (bookingMenu && !enabledMenuIds.includes(bookingMenu.id)) {
      throw { status: 403, code: "MODULE_DISABLED", message: "This module is not enabled for your salon.", module: "booking_management" };
    }
  }
  return link;
}

async function resolvePublicLocation(link: any, branchId?: string) {
  const branchEnabled = await isBranchModuleEnabledForSalon(link.salonId);
  if (link.branchId && branchEnabled) {
    if (branchId && branchId !== link.branchId) fail(400, "INVALID_BOOKING_BRANCH", "This booking link is restricted to another branch.");
    return { branchId: link.branchId, salonIds: [link.branchId] };
  }
  if (!branchEnabled) {
    const branches = await prisma.salon.findMany({ where: { parentId: link.salonId, isActive: true }, select: { id: true } });
    return { branchId: null, salonIds: [link.salonId, ...branches.map((branch) => branch.id)] };
  }
  if (branchId) {
    const branch = link.salon.branches.find((item: any) => item.id === branchId);
    if (!branch) fail(400, "INVALID_BOOKING_BRANCH", "The selected branch does not belong to this salon.");
    return { branchId, salonIds: [branchId] };
  }
  return { branchId: null, salonIds: [link.salonId] };
}

async function getLocationServices(link: any, location: { branchId: string | null; salonIds: string[] }) {
  let services = await prisma.service.findMany({
    where: { salonId: { in: location.salonIds }, isActive: true },
    select: { id: true, name: true, description: true, basePrice: true, baseDuration: true, images: { select: { url: true } } },
    orderBy: { name: "asc" },
  });
  if (!services.length && link.branchId) {
    services = await prisma.service.findMany({
      where: { salonId: link.salonId, isActive: true },
      select: { id: true, name: true, description: true, basePrice: true, baseDuration: true, images: { select: { url: true } } },
      orderBy: { name: "asc" },
    });
  }
  if (!services.length && location.branchId) {
    services = await prisma.service.findMany({
      where: { salonId: link.salonId, isActive: true },
      select: { id: true, name: true, description: true, basePrice: true, baseDuration: true, images: { select: { url: true } } },
      orderBy: { name: "asc" },
    });
  }
  return services;
}

async function publicStaff(staffIds: string[]) {
  return prisma.salonStaff.findMany({
    where: { id: { in: staffIds }, isActive: true },
    select: {
      id: true, salonId: true, role: true,
      user: { select: { id: true, firstName: true, lastName: true } },
      staffProfile: {
        select: {
          workingSchedule: {
            select: { workingDays: true, weeklyOffDays: true, shiftStartTime: true, shiftEndTime: true, breakStartTime: true, breakEndTime: true, appointmentAvailability: true, isActive: true, maximumDailyBookings: true },
          },
          serviceAssignments: { select: { serviceId: true } },
        },
      },
    },
  });
}

async function notifyDirectBooking(link: any, booking: any, customerMobile: string) {
  try {
    const connection = await prisma.whatsAppConnection.findFirst({
      where: { salonId: link.salonId, status: "CONNECTED" },
      orderBy: { updatedAt: "desc" },
    });
    if (!connection) return;
    const token = decrypt(connection.encryptedAccessToken);
    const provider = new MetaWhatsAppProvider(token, connection.phoneNumberId, connection.businessAccountId, connection.apiVersion);
    const message = `Booking confirmed with ${link.salon.name}. Booking ID: ${booking.bookingNumber || booking.id}. Date: ${booking.bookingDate.toISOString().slice(0, 10)}.`;
    await provider.sendTextMessage(customerMobile.replace(/^\+/, ""), message);
  } catch (_error) {
    // Public booking creation must remain successful when optional notifications are unavailable.
  }
}

export const directBookingService = {
  async getOwnerLink(actor: Actor, salonId: string) {
    await assertVendorSalon(actor, salonId);
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(salonId);
    const savedLinks = await prisma.salonBookingLink.findMany({
      where: { salonId },
      include: { branch: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });
    const links = branchModuleEnabled ? savedLinks : savedLinks.filter((item) => item.branchId === null);
    return {
      links,
      link: links.find((item) => item.branchId === null) ?? links[0] ?? null,
      publicUrls: links.map((item) => ({
        id: item.id,
        branchId: item.branchId,
        publicUrl: `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/book/${item.slug}`,
      })),
    };
  },

  async upsertOwnerLink(actor: Actor, salonId: string, payload: any) {
    const salon = await assertVendorSalon(actor, salonId);
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(salonId);
    const branchId = branchModuleEnabled ? payload.branchId ?? null : null;
    if (branchId) {
      const branch = await prisma.salon.findUnique({ where: { id: branchId }, select: { id: true, parentId: true, isActive: true } });
      if (!branch || branch.parentId !== salonId || !branch.isActive) fail(400, "INVALID_BOOKING_BRANCH", "The selected branch does not belong to this salon.");
    }
    const existing = await prisma.salonBookingLink.findFirst({ where: { salonId, branchId } });
    const data = {
      isActive: payload.isActive ?? true,
      whatsappMessage: payload.whatsappMessage === undefined ? existing?.whatsappMessage ?? null : payload.whatsappMessage,
      branchId,
    };
    const link = existing
      ? await prisma.salonBookingLink.update({ where: { id: existing.id }, data })
      : await prisma.salonBookingLink.create({ data: { ...data, salonId, slug: await (async () => {
        for (let i = 0; i < 5; i += 1) {
          const slug = generateSlug(salon.name);
          if (!await prisma.salonBookingLink.findUnique({ where: { slug } })) return slug;
        }
        throw { status: 409, code: "SLUG_GENERATION_FAILED", message: "Unable to generate a unique booking link." };
      })() } });
    return { link, publicUrl: `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/book/${link.slug}` };
  },

  async regenerateOwnerLink(actor: Actor, linkId: string) {
    const link = await prisma.salonBookingLink.findUnique({ where: { id: linkId }, include: { salon: { select: { id: true, name: true, ownerId: true } } } });
    if (!link) throw { status: 404, code: "BOOKING_LINK_NOT_FOUND", message: "Booking link not found." };
    await assertVendorSalon(actor, link.salonId);
    let slug = generateSlug(link.salon.name);
    while (await prisma.salonBookingLink.findUnique({ where: { slug } })) slug = generateSlug(link.salon.name);
    const updated = await prisma.salonBookingLink.update({ where: { id: linkId }, data: { slug } });
    return { link: updated, publicUrl: `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/book/${updated.slug}` };
  },

  async setOwnerLinkStatus(actor: Actor, linkId: string, isActive: boolean) {
    const link = await prisma.salonBookingLink.findUnique({ where: { id: linkId }, select: { id: true, salonId: true } });
    if (!link) throw { status: 404, code: "BOOKING_LINK_NOT_FOUND", message: "Booking link not found." };
    await assertVendorSalon(actor, link.salonId);
    return prisma.salonBookingLink.update({ where: { id: linkId }, data: { isActive } });
  },

  async whatsappShare(actor: Actor, linkId: string) {
    const link = await prisma.salonBookingLink.findUnique({ where: { id: linkId }, include: { salon: { select: { id: true, name: true, ownerId: true } } } });
    if (!link) throw { status: 404, code: "BOOKING_LINK_NOT_FOUND", message: "Booking link not found." };
    await assertVendorSalon(actor, link.salonId);
    const url = `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/book/${link.slug}`;
    const message = link.whatsappMessage?.trim() || `Hello! Welcome to ${link.salon.name}.\n\nYou can now book your appointment directly with us using the link below.\n\nBook your appointment:\n${url}\n\nWe look forward to serving you!`;
    const desktopUrl = `https://web.whatsapp.com/send?text=${encodeURIComponent(message)}`;
    const mobileUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
    return { url, message, desktopUrl, mobileUrl };
  },

  async getAdminStats(actor: Actor) {
    const isAdmin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
    const linkScope = isAdmin ? {} : { salon: { ownerId: actor.userId } };
    const bookingScope = isAdmin ? {} : { salon: { ownerId: actor.userId } };
    const [activeLinks, totalBookings, whatsappBookings, guestBookings, onlinePayments, payLaterBookings] = await Promise.all([
      prisma.salonBookingLink.count({ where: { isActive: true, ...linkScope } }),
      prisma.booking.count({ where: { bookingLinkId: { not: null }, ...bookingScope } }),
      prisma.booking.count({ where: { bookingLinkId: { not: null }, bookingSource: "WHATSAPP" as any, ...bookingScope } }),
      prisma.booking.count({ where: { bookingLinkId: { not: null }, guestBooking: { not: Prisma.DbNull }, ...bookingScope } }),
      prisma.payment.count({ where: { method: "RAZORPAY", status: "COMPLETED", booking: bookingScope } }),
      prisma.booking.count({ where: { bookingLinkId: { not: null }, payments: { some: { method: "CASH", status: "PENDING" } }, ...bookingScope } }),
    ]);
    return {
      totalDirectLinkBookings: totalBookings,
      whatsappGeneratedBookings: whatsappBookings,
      guestBookings,
      onlinePayments,
      payAtSalonBookings: payLaterBookings,
      activeBookingLinks: activeLinks,
      bookingConversionRate: activeLinks ? Math.round((totalBookings / activeLinks) * 100) : 0,
    };
  },

  async getPublicBooking(slug: string) {
    const link = await resolvePublicLink(slug);
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(link.salonId);
    const selected = branchModuleEnabled ? link.branch ?? link.salon : link.salon;
    const branches = branchModuleEnabled ? link.salon.branches : [];
    const razorpay = await publicConfiguration("VENDOR", link.salon.ownerId);
    const availablePaymentOptions: Array<"pay_later" | "pay_online"> = ["pay_later"];
    if (razorpay.enabled) availablePaymentOptions.push("pay_online");
    return {
      salon: {
        id: link.salon.id, name: link.salon.name, description: link.salon.description,
        logo: link.salon.images[0]?.url ?? null, images: link.salon.images.map((image: any) => image.url),
        address: selected.address, contact: selected.contacts.find((item: any) => item.isPrimary) ?? selected.contacts[0] ?? null,
        timings: selected.timings,
        cancellationPolicy: "Appointments can be cancelled from the salon booking management system.",
      },
      branches: branches.map((branch: any) => ({ id: branch.id, name: branch.name, address: branch.address, timings: branch.timings })),
      availablePaymentOptions,
      bookingLink: { slug: link.slug, isActive: link.isActive, branchId: branchModuleEnabled ? link.branchId : null },
    };
  },

  async getPublicServices(slug: string, branchId?: string) {
    const link = await resolvePublicLink(slug);
    const location = await resolvePublicLocation(link, branchId);
    const services = await getLocationServices(link, location);
    return { branchId: location.branchId, services: services.map((service) => ({ id: service.id, name: service.name, description: service.description, price: service.basePrice, duration: service.baseDuration, image: service.images[0]?.url ?? null })) };
  },

  async getPublicStaff(slug: string, branchId: string | undefined, serviceIds: string[]) {
    const link = await resolvePublicLink(slug);
    const location = await resolvePublicLocation(link, branchId);
    const staffRows = await prisma.salonStaff.findMany({
      where: { salonId: { in: location.salonIds }, isActive: true },
      select: { id: true, salonId: true, role: true, user: { select: { firstName: true, lastName: true } }, staffProfile: { select: { serviceAssignments: { select: { serviceId: true } }, workingSchedule: { select: { appointmentAvailability: true, isActive: true, workingDays: true, weeklyOffDays: true, shiftStartTime: true, shiftEndTime: true } } } } },
      orderBy: { createdAt: "asc" },
    });
    const unique = new Map<string, any>();
    for (const staff of staffRows) {
      const assignments = staff.staffProfile?.serviceAssignments.map((item) => item.serviceId) ?? [];
      if (serviceIds.length && assignments.length && !serviceIds.some((id) => assignments.includes(id))) continue;
      const schedule = staff.staffProfile?.workingSchedule;
      if (schedule && (!schedule.isActive || schedule.appointmentAvailability === false)) continue;
      unique.set(staff.id, { id: staff.id, name: fullName(staff.user), designation: staff.role, appointmentAvailable: true });
    }
    return { branchId: location.branchId, staff: [{ id: "ANY_AVAILABLE", name: "Any Available Staff", designation: null, appointmentAvailable: true }, ...unique.values()] };
  },

  async getPublicAvailability(slug: string, params: any) {
    const link = await resolvePublicLink(slug);
    const location = await resolvePublicLocation(link, params.branchId);
    const serviceIds = String(params.serviceIds).split(",").filter(Boolean);
    const locationServices = await getLocationServices(link, location);
    const services = locationServices.filter((service) => serviceIds.includes(service.id));
    if (!services.length || services.length !== new Set(serviceIds).size) fail(400, "INVALID_DIRECT_BOOKING_SERVICES", "One or more selected services are unavailable.");
    const duration = services.reduce((sum, service) => sum + service.baseDuration, 0);
    const date = String(params.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, "INVALID_BOOKING_DATE", "Date must use YYYY-MM-DD.");
    const dayName = new Date(`${date}T12:00:00.000Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }).toLowerCase();

    const venue = location.branchId ? await prisma.salon.findUnique({ where: { id: location.branchId }, select: { timings: true } }) : link.salon;
    const timings = (venue?.timings as any) ?? {};
    const dayTiming = timings[dayName];
    if (!dayTiming || dayTiming.isOpen === false) return { branchId: location.branchId, date, durationMinutes: duration, slots: [] };

    let staffFilter: any = { salonId: { in: location.salonIds }, isActive: true };
    if (params.staffId && params.staffId !== "ANY_AVAILABLE") staffFilter.id = params.staffId;
    const staffRows = await publicStaff(await (async () => (await prisma.salonStaff.findMany({ where: staffFilter, select: { id: true } })).map((item) => item.id))());
    let eligible = staffRows.filter((staff) => {
      const assignments = staff.staffProfile?.serviceAssignments.map((item) => item.serviceId) ?? [];
      return !serviceIds.length || !assignments.length || serviceIds.some((id) => assignments.includes(id));
    });

    const workOpen = dayTiming.open ?? "09:00";
    const workClose = dayTiming.close ?? "21:00";
    const slots: Array<{ start: string; end: string; available: boolean }> = [];
    for (let minutes = parseInt(workOpen.slice(0, 2)) * 60 + parseInt(workOpen.slice(3)); minutes + duration <= parseInt(workClose.slice(0, 2)) * 60 + parseInt(workClose.slice(3)); minutes += 30) {
      const start = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
      const endMinutes = minutes + duration;
      const end = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
      const startAt = new Date(`${date}T${start}:00.000Z`);
      const endAt = new Date(`${date}T${end}:00.000Z`);
      let available = false;
      for (const staff of eligible) {
        const schedule = staff.staffProfile?.workingSchedule;
        if (schedule?.weeklyOffDays.includes(dayName.toUpperCase()) || (schedule?.workingDays.length && !schedule.workingDays.includes(dayName.toUpperCase()))) continue;
        if (schedule?.shiftStartTime && start < schedule.shiftStartTime) continue;
        if (schedule?.shiftEndTime && end > schedule.shiftEndTime) continue;
        if (schedule?.breakStartTime && schedule?.breakEndTime && start < schedule.breakEndTime && end > schedule.breakStartTime) continue;
        const bookings = await prisma.booking.findMany({ where: { staffId: staff.id, bookingDate: { gte: new Date(`${date}T00:00:00.000Z`), lt: new Date(`${date}T23:59:59.999Z`) }, status: { notIn: ["CANCELLED", "NO_SHOW"] } }, include: { services: { include: { service: true, combo: true } } } });
        const conflict = bookings.some((booking) => {
          const length = booking.services.reduce((sum, item) => sum + (item.service?.baseDuration ?? item.combo?.duration ?? 30), 0);
          const bookingEnd = booking.bookingDate.getTime() + length * 60000;
          return startAt.getTime() < bookingEnd && endAt.getTime() > booking.bookingDate.getTime();
        });
        if (!conflict) { available = true; break; }
      }
      slots.push({ start, end, available });
    }
    return { branchId: location.branchId, date, durationMinutes: duration, slots };
  },

  async checkCustomer(slugOrSalonId: string, payload: any) {
    const salonId = payload.salonId;
    const salon = await prisma.salon.findUnique({ where: { id: salonId }, select: { id: true, isActive: true } });
    if (!salon || !salon.isActive) fail(404, "SALON_NOT_FOUND", "Salon not found.");
    const customer = await findSalonCustomerByMobile(salonId, payload.mobile);
    return { salonId, exists: Boolean(customer), canContinueWithoutDetails: Boolean(customer) };
  },

  async createGuestBooking(payload: any, ip: string) {
    const link = await resolvePublicLink(payload.slug);
    const location = await resolvePublicLocation(link, payload.branchId ?? undefined);
    const branchId = location.branchId;

    const serviceIds = payload.services.map((item: any) => item.serviceId);
    const locationServices = await getLocationServices(link, location);
    const services = locationServices.filter((service) => serviceIds.includes(service.id));
    if (services.length !== new Set(serviceIds).size) fail(400, "INVALID_DIRECT_BOOKING_SERVICES", "One or more selected services are unavailable.");

    const staffRows = await prisma.salonStaff.findMany({
      where: { salonId: { in: location.salonIds }, isActive: true },
      select: { id: true, salonId: true, staffProfile: { select: { serviceAssignments: { select: { serviceId: true } } } } },
    });
    let staff = payload.staffId && payload.staffId !== "ANY_AVAILABLE"
      ? staffRows.find((item) => item.id === payload.staffId)
      : staffRows[0];
    if (staff) {
      const assignments = staff.staffProfile?.serviceAssignments.map((item: any) => item.serviceId) ?? [];
      if (assignments.length && !serviceIds.every((id: string) => assignments.includes(id))) {
        staff = payload.staffId && payload.staffId !== "ANY_AVAILABLE"
          ? undefined
          : staffRows.find((item) => {
              const assigned = item.staffProfile?.serviceAssignments.map((assignment: any) => assignment.serviceId) ?? [];
              return !assigned.length || serviceIds.every((id: string) => assigned.includes(id));
            });
      }
    }
    if (!staff) throw { status: 400, code: "NO_AVAILABLE_STAFF", message: "No active staff is available for this booking." };

    const bookingDateTime = new Date(`${payload.bookingDate}T${payload.startTime}:00.000Z`);
    if (Number.isNaN(bookingDateTime.getTime()) || bookingDateTime <= new Date()) fail(400, "INVALID_BOOKING_SLOT", "The selected date and time are invalid.");
    const duration = services.reduce((sum, service) => sum + service.baseDuration, 0);
    const endTime = new Date(bookingDateTime.getTime() + duration * 60000);

    const lockKey = `lock:booking:staff:${staff.id}:date:${bookingDateTime.toISOString().slice(0, 10)}`;
    const locked = await acquireLock(lockKey, 15000);
    if (!locked) fail(409, "BOOKING_SLOT_LOCKED", "This slot is currently being booked. Please try again.");
    const mobile = normalizeMobile(payload.customer.mobile);

    try {
      const result = await prisma.$transaction(async (tx) => {
        const conflicts = await tx.booking.findMany({
          where: { staffId: staff!.id, bookingDate: { gte: new Date(bookingDateTime.getTime() - 24 * 60 * 60000), lt: new Date(bookingDateTime.getTime() + 24 * 60 * 60000) }, status: { notIn: ["CANCELLED", "NO_SHOW"] } },
          include: { services: { include: { service: true, combo: true } } },
        });
        for (const booking of conflicts) {
          const bookingDuration = booking.services.reduce((sum, item) => sum + (item.service?.baseDuration ?? item.combo?.duration ?? 30), 0);
          const bookingEnd = booking.bookingDate.getTime() + bookingDuration * 60000;
          if (bookingDateTime.getTime() < bookingEnd && endTime.getTime() > booking.bookingDate.getTime()) {
            fail(409, "BOOKING_SLOT_UNAVAILABLE", "The selected slot is no longer available.");
          }
        }
        if (payload.idempotencyKey) {
          const duplicate = await tx.booking.findFirst({
            where: {
              bookingLinkId: link.id,
              guestBooking: { path: ["idempotencyKey"], equals: payload.idempotencyKey },
            },
            select: { id: true },
          });
          if (duplicate) fail(409, "DUPLICATE_DIRECT_BOOKING", "This booking request has already been submitted.");
        }

        const { customer } = await resolveSalonCustomer(tx, link.salonId, {
          mobile: payload.customer.mobile,
          countryCode: "+91",
          firstName: payload.customer.firstName,
          lastName: payload.customer.lastName,
          gender: payload.customer.gender,
          address: payload.customer.address,
          dob: dobFromAge(payload.customer.age),
        });

        const totalAmount = services.reduce((sum, service) => sum + service.basePrice, 0);
        const gstConfig = await gstService.getOrCreateGSTConfig(link.salonId);
        const gstCalculation = gstService.applyGSTToBooking(totalAmount, 0, gstConfig.cgstRate, gstConfig.sgstRate, gstConfig.igstRate, "CGST_SGST", gstConfig.isActive);
        const bookingNumber = `ZP-${new Date().getUTCFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
        const source = payload.source === "WHATSAPP" ? "WHATSAPP" : "DIRECT_LINK";

        const booking = await tx.booking.create({
          data: {
            bookingNumber,
            bookingLinkId: link.id,
            salonId: link.salonId,
            branchId,
            customerId: customer.id,
            staffId: staff!.id,
            gstConfigurationId: gstConfig.id,
            bookingDate: bookingDateTime,
            status: BookingStatus.PENDING,
            medium: BookingMedium.ONLINE,
            bookingSource: source as any,
            totalAmount,
            finalAmount: gstCalculation.finalAmount,
            discountAmount: gstCalculation.discountAmount,
            taxableAmount: gstCalculation.taxableAmount,
            cgstAmount: gstCalculation.cgstAmount,
            sgstAmount: gstCalculation.sgstAmount,
            igstAmount: gstCalculation.igstAmount,
            totalTaxAmount: gstCalculation.totalTaxAmount,
            guestBooking: {
              mobile,
              firstName: payload.customer.firstName ?? null,
              lastName: payload.customer.lastName ?? null,
              gender: payload.customer.gender ?? null,
              age: payload.customer.age ?? null,
              address: payload.customer.address ?? null,
              customerType: payload.customer.customerType ?? "new",
              idempotencyKey: payload.idempotencyKey ?? null,
              ip,
            },
            services: {
              create: services.map((service) => ({
                serviceId: service.id,
                name: service.name,
                price: service.basePrice,
                quantity: 1,
              })),
            },
          },
        });

        if (payload.paymentMethod === "pay_later") {
          await tx.payment.create({
            data: { bookingId: booking.id, amount: gstCalculation.finalAmount, method: PaymentMethod.CASH, paymentMode: BillingPaymentMode.MANUAL, status: PaymentStatus.PENDING },
          });
          return { booking, payment: { method: "pay_later", status: "PENDING" }, checkout: null };
        }

        const { client, config } = await createRazorpayClient("VENDOR", link.salon.ownerId);
        const order = await client.orders.create({
          amount: Math.round(gstCalculation.finalAmount * 100),
          currency: "INR",
          receipt: bookingNumber,
          notes: { bookingId: booking.id, salonId: link.salonId, bookingSource: source },
        });
        await tx.payment.create({
          data: { bookingId: booking.id, amount: gstCalculation.finalAmount, method: PaymentMethod.RAZORPAY, paymentMode: BillingPaymentMode.ONLINE, status: PaymentStatus.PENDING, transactionId: order.id },
        });
        return {
          booking,
          payment: { method: "pay_online", status: "PENDING" },
          checkout: { keyId: config.keyId, orderId: order.id, amount: order.amount, currency: order.currency },
        };
      }, { isolationLevel: "Serializable" });
      await notifyDirectBooking(link, result.booking, mobile);
      return result;
    } finally {
      await releaseLock(lockKey);
    }
  },

  async verifyPublicPayment(payload: any) {
    const booking = await prisma.booking.findUnique({
      where: { id: payload.bookingId },
      include: { salon: { select: { ownerId: true } }, bookingLink: { select: { isActive: true } } },
    });
    if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    if (!booking.bookingLink?.isActive) throw { status: 400, code: "BOOKING_LINK_INACTIVE", message: "This booking link is inactive." };
    const { config } = await createRazorpayClient("VENDOR", booking.salon.ownerId);
    const payment = await prisma.payment.findFirst({ where: { bookingId: booking.id, transactionId: payload.razorpayOrderId, method: PaymentMethod.RAZORPAY } });
    if (!payment) throw { status: 404, code: "PAYMENT_NOT_FOUND", message: "Payment transaction not found." };
    const expected = crypto.createHmac("sha256", config.keySecret).update(`${payload.razorpayOrderId}|${payload.razorpayPaymentId}`).digest("hex");
    const supplied = Buffer.from(payload.razorpaySignature);
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(expected), supplied)) {
      fail(400, "PAYMENT_VERIFICATION_FAILED", "Payment signature verification failed.");
    }
    return prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({ where: { id: payment.id, status: { not: PaymentStatus.COMPLETED } }, data: { status: PaymentStatus.COMPLETED, transactionId: payload.razorpayPaymentId, completedAt: new Date(), failureReason: null } });
      if (claimed.count) {
        await tx.booking.update({ where: { id: booking.id }, data: { totalPaid: { increment: payment.amount }, status: BookingStatus.CONFIRMED } });
      }
      return tx.payment.findUnique({ where: { id: payment.id } });
    });
  },
};
