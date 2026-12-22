import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { Gender, Prisma } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { normalizeEnumToken, normalizeFilterValue, normalizePagination } from '../../common/utils/filter-utils';
import { normalizePhone } from '../whatsapp/utils/phone';
import { hasSalonPermission } from '../../common/utils/permission.util';
import logger from '../../infrastructure/logger/logger';

type CustomerInput = {
  userId?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  mobile?: string;
  countryCode?: string;
  email?: string;
  gender?: string;
  address?: string;
  dob?: Date;
};

const customerSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  countryCode: true,
  gender: true,
  dob: true,
  address: true,
} as const;

const customerPublicSelect = {
  id: true,
  firstName: true,
  lastName: true,
  phone: true,
  countryCode: true,
  email: true,
  gender: true,
  dob: true,
  createdAt: true,
} as const;

const customerPublicProfile = (user: {
  id: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  countryCode: string | null;
  email: string | null;
  gender: Gender | null;
  dob: Date | null;
  createdAt: Date;
}) => ({
  id: user.id,
  firstName: user.firstName,
  lastName: user.lastName,
  phone: user.phone,
  countryCode: user.countryCode,
  email: user.email,
  gender: user.gender,
  dob: user.dob,
  createdAt: user.createdAt,
});

export const customerVisitProfile = (bookings: any[], now = new Date()) => {
  const completed = bookings.filter((booking) => booking.status === "DONE");
  const cancelled = bookings.filter((booking) => ["CANCELLED", "NO_SHOW"].includes(booking.status));
  const upcoming = bookings.filter((booking) =>
    ["CONFIRMED", "PENDING", "CHECKED_IN", "IN_PROGRESS"].includes(booking.status) && booking.bookingDate >= now,
  );
  const serviceCounts = new Map<string, { id: string; name: string; count: number }>();
  const staffCounts = new Map<string, { id: string; name: string; count: number }>();

  for (const booking of completed) {
    for (const service of booking.services ?? []) {
      const id = service.serviceId ?? service.comboId;
      if (!id) continue;
      const current = serviceCounts.get(id) ?? { id, name: service.name, count: 0 };
      current.count += 1;
      serviceCounts.set(id, current);
    }
    if (booking.staffId && booking.staff?.user) {
      const current = staffCounts.get(booking.staffId) ?? {
        id: booking.staffId,
        name: `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim(),
        count: 0,
      };
      current.count += 1;
      staffCounts.set(booking.staffId, current);
    }
  }

  const firstVisit = completed.reduce<Date | null>(
    (first, booking) => !first || booking.bookingDate < first ? booking.bookingDate : first,
    null,
  );
  const lastVisit = completed.reduce<Date | null>(
    (last, booking) => !last || booking.bookingDate > last ? booking.bookingDate : last,
    null,
  );
  const totalSpentCents = completed.reduce((sum, booking) => sum + Math.round(Number(booking.totalPaid ?? 0) * 100), 0);
  const totalSpent = Number((totalSpentCents / 100).toFixed(2));
  const completedVisits = completed.length;
  const favouriteService = [...serviceCounts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0];
  const preferredStaff = [...staffCounts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0];

  return {
    segment: completedVisits >= 6 ? "LOYAL" : completedVisits >= 2 ? "REPEAT" : "NEW",
    completedVisits,
    cancelled: cancelled.length,
    upcoming: upcoming.length,
    totalSpent,
    avgTicket: completedVisits ? Number((totalSpentCents / completedVisits / 100).toFixed(2)) : 0,
    firstVisit,
    lastVisit,
    favouriteService: favouriteService ? { id: favouriteService.id, name: favouriteService.name } : null,
    preferredStaff: preferredStaff ? { id: preferredStaff.id, name: preferredStaff.name } : null,
  };
};

const normalizeMobile = (mobile: string, countryCode = '+91') => {
  try {
    const normalizedMobile = normalizePhone(mobile, countryCode);
    const normalizedCountryCode = countryCode.startsWith('+') ? countryCode : `+${countryCode}`;
    const phone = mobile.trim().startsWith('+')
      ? normalizedMobile
      : normalizedMobile.slice(normalizedCountryCode.length);
    return {
      normalizedMobile,
      digits: normalizedMobile.slice(1),
      phone,
      countryCode: normalizedCountryCode,
    };
  } catch {
    throw Object.assign(new Error('Enter a valid mobile number'), { status: 400, code: 'INVALID_MOBILE' });
  }
};

export async function findSalonCustomerByMobile(salonId: string, mobile: string, countryCode?: string) {
  const normalized = normalizeMobile(mobile, countryCode);
  let matches: Array<{ id: string }>;
  try {
    matches = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT u."id"
    FROM "SalonCustomer" sc
    JOIN "User" u ON u."id" = sc."userId"
    WHERE sc."salonId" = ${salonId}
      AND (
        CASE
          WHEN left(u."phone", 1) = '+'
            THEN regexp_replace(u."phone", '[^0-9]', '', 'g')
          ELSE regexp_replace(u."countryCode", '[^0-9]', '', 'g')
            || regexp_replace(regexp_replace(u."phone", '[^0-9]', '', 'g'), '^0+', '', 'g')
        END
      ) = ${normalized.digits}
    LIMIT 1
    `);
  } catch (error) {
    logger.error('salon_customer_lookup_failed', {
      salonId,
      location: 'customer.service.findSalonCustomerByMobile',
      errorName: error instanceof Error ? error.name : undefined,
      errorMessage: error instanceof Error ? error.message : String(error),
      databaseCode: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
    });
    throw error;
  }
  if (!matches[0]) return null;
  return prisma.user.findUnique({ where: { id: matches[0].id }, select: customerSelect });
}

const customerGender = (gender?: string): Gender | undefined => {
  if (!gender) return undefined;
  if (gender === 'MALE') return Gender.MALE;
  if (gender === 'FEMALE') return Gender.FEMALE;
  if (gender === 'OTHER') return Gender.OTHER;
  if (gender === 'PREFER_NOT_TO_SAY') return Gender.PREFER_NOT_TO_SAY;
  throw { status: 400, message: 'Invalid gender.' };
};

const customerDetails = (input?: CustomerInput) => ({
  firstName: input?.firstName?.trim(),
  lastName: input?.lastName?.trim(),
  email: input?.email?.trim().toLowerCase(),
  gender: customerGender(input?.gender),
  address: input?.address?.trim(),
  dob: input?.dob,
});

async function ensureSalonCustomerMapping(
  tx: Prisma.TransactionClient,
  salonId: string,
  userId: string,
  context: { requestId?: string; source?: 'BOOKING' | 'WALK_IN' | 'ONLINE' | 'WHATSAPP' },
) {
  try {
    const mapping = await tx.salonCustomer.upsert({
      where: { salonId_userId: { salonId, userId } },
      update: {},
      create: {
        salonId,
        userId,
        ...(context.source ? { source: context.source } : {}),
      },
      include: { user: { select: customerSelect } },
    });
    if (!mapping.source && context.source) {
      await tx.salonCustomer.update({ where: { id: mapping.id }, data: { source: context.source } });
    }
    return mapping;
  } catch (error) {
    logger.error('salon_customer_mapping_failed', {
      requestId: context.requestId,
      salonId,
      userId,
      location: 'customer.service.ensureSalonCustomerMapping',
      errorName: error instanceof Error ? error.name : undefined,
      errorMessage: error instanceof Error ? error.message : String(error),
      databaseCode: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
    });
    throw error;
  }
}

const assertSalonAccess = async (salonId: string, actor: { userId: string; roles: string[] }) => {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { id: true, parentId: true, isActive: true },
  });
  if (!salon || !salon.isActive) {
    throw Object.assign(new Error('Salon not found'), { status: 404, code: 'SALON_NOT_FOUND' });
  }
  if (!await hasSalonPermission(salonId, actor.userId, actor.roles)) {
    throw Object.assign(new Error('You do not have access to this salon'), { status: 403, code: 'SALON_ACCESS_DENIED' });
  }
  return salon.parentId ?? salon.id;
};

export async function resolveSalonCustomer(
  tx: Prisma.TransactionClient,
  salonId: string,
  input: CustomerInput = {},
  existingCustomerId?: string,
  context: {
    requestId?: string;
    source?: 'BOOKING' | 'WALK_IN' | 'ONLINE' | 'WHATSAPP';
  } = {},
) {
  const mobile = input.mobile ?? input.phone;
  const details = customerDetails(input);

  if (existingCustomerId) {
    let user;
    let salon;
    try {
      [user, salon] = await Promise.all([
        tx.user.findUnique({ where: { id: existingCustomerId } }),
        tx.salon.findFirst({ where: { id: salonId, isActive: true }, select: { id: true } }),
      ]);
    } catch (error) {
      logger.error('salon_customer_lookup_failed', {
        requestId: context.requestId,
        salonId,
        customerId: existingCustomerId,
        location: 'customer.service.resolveSalonCustomer.existingCustomer',
        errorName: error instanceof Error ? error.name : undefined,
        errorMessage: error instanceof Error ? error.message : String(error),
        databaseCode: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
      });
      throw error;
    }
    if (!user) {
      throw Object.assign(new Error('Customer not found'), { status: 404, code: 'CUSTOMER_NOT_FOUND' });
    }
    if (!salon) {
      throw Object.assign(new Error('Salon not found or inactive'), { status: 404, code: 'SALON_NOT_FOUND' });
    }
    if (mobile && normalizeMobile(user.phone, user.countryCode).normalizedMobile !== normalizeMobile(mobile, input.countryCode).normalizedMobile) {
      throw Object.assign(new Error('Customer ID does not match the supplied mobile number'), { status: 400, code: 'CUSTOMER_MOBILE_MISMATCH' });
    }
    const mapping = await ensureSalonCustomerMapping(tx, salonId, existingCustomerId, context);
    return { customer: await updateCustomerDetails(tx, mapping.user, details), created: false };
  }

  if (!mobile) {
    throw Object.assign(new Error('A customer mobile number is required'), { status: 400, code: 'CUSTOMER_MOBILE_REQUIRED' });
  }
  const normalized = normalizeMobile(mobile, input.countryCode);

  try {
    await tx.$queryRaw<Array<{ lockResult: string }>>(Prisma.sql`
      SELECT pg_advisory_xact_lock(hashtext(${`customer-mobile:${normalized.digits}`})::bigint)::text AS "lockResult"
    `);
  } catch (error) {
    logger.error('salon_customer_advisory_lock_failed', {
      requestId: context.requestId,
      location: 'customer.service.resolveSalonCustomer.advisoryLock',
      inTransaction: true,
      databaseCode: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
    });
    throw error;
  }

  let matches: Array<{ id: string }>;
  try {
    matches = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT u."id"
    FROM "User" u
    WHERE (
        CASE
          WHEN left(u."phone", 1) = '+'
            THEN regexp_replace(u."phone", '[^0-9]', '', 'g')
          ELSE regexp_replace(u."countryCode", '[^0-9]', '', 'g')
            || regexp_replace(regexp_replace(u."phone", '[^0-9]', '', 'g'), '^0+', '', 'g')
        END
      ) = ${normalized.digits}
      AND (
        u."source"::text = 'CUSTOMER'
        OR EXISTS (SELECT 1 FROM "SalonCustomer" sc WHERE sc."userId" = u."id")
        OR EXISTS (
          SELECT 1
          FROM "UserRole" ur
          JOIN "Role" r ON r."id" = ur."roleId"
          WHERE ur."userId" = u."id" AND r."name" = 'CUSTOMER'
        )
      )
    ORDER BY CASE WHEN EXISTS (
      SELECT 1 FROM "SalonCustomer" local_sc
      WHERE local_sc."salonId" = ${salonId} AND local_sc."userId" = u."id"
    ) THEN 0 ELSE 1 END, u."createdAt" ASC
    LIMIT 1
    `);
  } catch (error) {
    logger.error('salon_customer_lookup_failed', {
      requestId: context.requestId,
      salonId,
      location: 'customer.service.resolveSalonCustomer.mobile',
      errorName: error instanceof Error ? error.name : undefined,
      errorMessage: error instanceof Error ? error.message : String(error),
      databaseCode: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
    });
    throw error;
  }

  if (matches[0]) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: matches[0].id } });
    const mapping = await ensureSalonCustomerMapping(tx, salonId, user.id, context);
    return { customer: await updateCustomerDetails(tx, mapping.user, details), created: false };
  }

  if (details.email) {
    const emailOwner = await tx.user.findUnique({ where: { email: details.email }, select: { id: true } });
    if (emailOwner) {
      throw Object.assign(new Error('This email address is already associated with another account'), { status: 409, code: 'CUSTOMER_EMAIL_IN_USE' });
    }
  }

  let customer;
  try {
    customer = await tx.user.create({
      data: {
        firstName: details.firstName || 'Guest',
        lastName: details.lastName || null,
        email: details.email || `guest-${crypto.randomUUID()}@guest.zippsalon.local`,
        phone: normalized.phone,
        countryCode: normalized.countryCode,
        password: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12),
        passwordConfigured: false,
        source: 'CUSTOMER',
        gender: details.gender,
        address: details.address || null,
        dob: details.dob,
      },
    });
  } catch (error) {
    logger.error('salon_customer_creation_failed', {
      requestId: context.requestId,
      salonId,
      location: 'customer.service.resolveSalonCustomer.createUser',
      errorName: error instanceof Error ? error.name : undefined,
      errorMessage: error instanceof Error ? error.message : String(error),
      databaseCode: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
    });
    throw error;
  }
  await ensureSalonCustomerMapping(tx, salonId, customer.id, context);
  const role = await tx.role.upsert({ where: { name: 'CUSTOMER' }, update: {}, create: { name: 'CUSTOMER' } });
  await tx.userRole.create({ data: { userId: customer.id, roleId: role.id } });
  return { customer, created: true };
}

async function updateCustomerDetails(
  tx: Prisma.TransactionClient,
  user: { id: string; firstName: string; lastName: string | null; email: string; gender: Gender | null; address: string | null; dob: Date | null },
  details: ReturnType<typeof customerDetails>,
) {
  const update: Prisma.UserUpdateInput = {};
  if (details.firstName && (!user.firstName || user.firstName === 'Guest')) update.firstName = details.firstName;
  if (details.lastName && !user.lastName) update.lastName = details.lastName;
  if (details.gender && !user.gender) update.gender = details.gender;
  if (details.address && !user.address) update.address = details.address;
  if (details.dob && !user.dob) update.dob = details.dob;
  if (details.email && user.email.endsWith('@guest.zippsalon.local')) {
    const emailOwner = await tx.user.findUnique({ where: { email: details.email }, select: { id: true } });
    if (emailOwner && emailOwner.id !== user.id) {
      throw Object.assign(new Error('This email address is already associated with another account'), { status: 409, code: 'CUSTOMER_EMAIL_IN_USE' });
    }
    update.email = details.email;
  }
  return Object.keys(update).length
    ? tx.user.update({ where: { id: user.id }, data: update })
    : tx.user.findUniqueOrThrow({ where: { id: user.id } });
}

const customerStatusAliases: Record<string, string> = {
  active: 'ACTIVE',
  inactive: 'INACTIVE',
};

export const customerService = {
  async getAllCustomers(salonId?: string, params: any = {}, ownerId?: string, exportAll = false) {
    const normalizedSearch = normalizeFilterValue(params.search ?? params.q ?? '');
    const rawStatus = normalizeFilterValue(params.status);
    const normalizedStatus = rawStatus ? normalizeEnumToken(rawStatus, customerStatusAliases) : undefined;
    const normalizedSalonId = normalizeFilterValue(salonId && salonId !== 'all' ? salonId : params.salonId);
    const normalizedBranchId = normalizeFilterValue(params.branchId);
    const normalizedVendorId = normalizeFilterValue(params.vendorId);
    const normalizedCountry = normalizeFilterValue(params.country);
    const normalizedCity = normalizeFilterValue(params.city);
    const normalizedState = normalizeFilterValue(params.state);
    const { page, limit, skip } = normalizePagination(params.page, params.limit, { page: 1, limit: 10 });

    const where: any = {
      user: {
        ...(normalizedStatus ? { isActive: normalizedStatus === 'ACTIVE' } : {}),
        ...(normalizedSearch ? { OR: [
          { firstName: { contains: normalizedSearch, mode: 'insensitive' } },
          { lastName: { contains: normalizedSearch, mode: 'insensitive' } },
          { email: { contains: normalizedSearch, mode: 'insensitive' } },
          { phone: { contains: normalizedSearch, mode: 'insensitive' } },
        ] } : {}),
      },
    };

    if (normalizedBranchId) {
      where.OR = [
        { salonId: normalizedBranchId },
        { user: { customerBookings: { some: { branchId: normalizedBranchId } } } },
      ];
    } else if (normalizedSalonId) {
      where.salon = {
        OR: [
          { id: normalizedSalonId },
          { parentId: normalizedSalonId },
        ],
      };
    }

    if (ownerId) {
      const allowedSalons = await prisma.salon.findMany({
        where: { OR: [{ ownerId }, { parent: { ownerId } }] },
        select: { id: true, parentId: true },
      });
      const allowedSalonIds = new Set(allowedSalons.map((salon) => salon.id));

      if (normalizedSalonId && !allowedSalonIds.has(normalizedSalonId)) {
        throw Object.assign(new Error('You do not have access to this salon'), { status: 403, code: 'SALON_ACCESS_DENIED' });
      }

      if (normalizedBranchId) {
        const branch = await prisma.salon.findUnique({
          where: { id: normalizedBranchId },
          select: { id: true, parentId: true, ownerId: true },
        });
        const branchAllowed = branch && (branch.ownerId === ownerId || (branch.parentId && allowedSalonIds.has(branch.parentId)));
        if (!branch) {
          throw { status: 404, message: 'Branch not found' };
        }
        if (!branchAllowed) {
          throw Object.assign(new Error('You do not have access to this branch'), { status: 403, code: 'BRANCH_ACCESS_DENIED' });
        }
      }

      where.AND = [
        ...(where.AND || []),
        {
          salon: {
            OR: [
              { ownerId },
              { parent: { ownerId } },
            ],
          },
        },
      ];
    }

    if (normalizedCountry || normalizedCity || normalizedState || normalizedVendorId) {
      where.AND = [...(where.AND || []), {
        salon: {
          ...(normalizedVendorId ? { ownerId: normalizedVendorId } : {}),
          ...((normalizedCountry || normalizedCity || normalizedState) ? { address: { ...(normalizedCountry && { country: { equals: normalizedCountry, mode: 'insensitive' } }), ...(normalizedCity && { city: { equals: normalizedCity, mode: 'insensitive' } }), ...(normalizedState && { state: { equals: normalizedState, mode: 'insensitive' } }) } } : {}),
        },
      }];
    }

    const createdStart = params.createdFrom ?? params.dateFrom;
    const createdEnd = params.createdTo ?? params.dateTo;
    if (createdStart || createdEnd) {
      const gte = createdStart ? new Date(createdStart) : undefined;
      let lte = createdEnd ? new Date(createdEnd) : undefined;
      if (lte && /^\d{4}-\d{2}-\d{2}$/.test(String(createdEnd).trim())) {
        lte.setHours(23, 59, 59, 999);
      }
      where.createdAt = {
        ...(gte && { gte }),
        ...(lte && { lte }),
      };
    }

    const [customers, total] = await Promise.all([
      prisma.salonCustomer.findMany({
        where,
        include: {
          salon: { select: { id: true, name: true, parentId: true, parent: { select: { id: true, name: true } } } },
          user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, gender: true, dob: true, createdAt: true } },
        },
        ...(exportAll ? {} : { skip, take: limit }),
        orderBy: { createdAt: 'desc' },
      }),
      prisma.salonCustomer.count({ where }),
    ]);

    return {
      customers,
      meta: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  },

  async searchCustomers(query: string) {
    return prisma.user.findMany({
      where: {
        OR: [
          { email: { contains: query, mode: 'insensitive' } },
          { phone: { contains: query, mode: 'insensitive' } },
          { firstName: { contains: query, mode: 'insensitive' } },
          { lastName: { contains: query, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        countryCode: true,
      },
      take: 10,
    });
  },

  async findOrCreateCustomer(
    salonId: string,
    payload: CustomerInput,
    actor?: { userId: string; roles: string[] },
    requestId?: string,
  ) {
    const effectiveSalonId = actor ? await assertSalonAccess(salonId, actor) : salonId;
    const normalizedPayload = {
      ...payload,
      mobile: payload.mobile ?? payload.phone,
    };
    return prisma.$transaction(async (tx) => {
      return resolveSalonCustomer(tx, effectiveSalonId, normalizedPayload, payload.userId, { requestId });
    });
  },

  async lookupCustomerByMobile(salonId: string, mobile: string, countryCode: string | undefined, actor: { userId: string; roles: string[] }) {
    const effectiveSalonId = await assertSalonAccess(salonId, actor);
    return findSalonCustomerByMobile(effectiveSalonId, mobile, countryCode);
  },

  async getCustomerById(salonId: string, customerId: string) {
    return prisma.salonCustomer.findUnique({
      where: {
        salonId_userId: {
          salonId,
          userId: customerId,
        },
      },
      include: { user: { select: customerPublicSelect } },
    });
  },

  async getCustomerFullDetails(userId: string, salonId?: string) {
    const where: any = { customerId: userId };
    if (salonId) {
      where.OR = [
        { salonId },
        { branchId: salonId },
      ];
    }

    const [bookings, salonMappings] = await Promise.all([
      prisma.booking.findMany({
        where,
        include: { 
          services: true, 
          payments: true,
          staff: { include: { user: { select: { firstName: true, lastName: true } } } },
          salon: { select: { id: true, name: true } }
        },
        orderBy: { bookingDate: 'desc' }
      }),
      prisma.salonCustomer.findMany({
        where: { userId },
        include: { salon: { select: { id: true, name: true } }, user: { select: customerPublicSelect } }
      })
    ]);

    if (salonMappings.length === 0) throw { status: 404, message: "Customer not found" };
    const user = customerPublicProfile(salonMappings[0].user);

    const totalBookings = bookings.length;
    const totalAmount = bookings.reduce((sum, b) => sum + b.finalAmount, 0);
    const totalPaid = bookings.reduce((sum, b) => sum + b.totalPaid, 0);
    const balance = totalAmount - totalPaid;

    return {
      customer: user,
      profile: customerVisitProfile(bookings),
      salonsVisited: salonMappings.map(m => m.salon),
      stats: {
        totalBookings,
        totalAmount,
        totalPaid,
        balance
      },
      bookings
    };
  }
};
