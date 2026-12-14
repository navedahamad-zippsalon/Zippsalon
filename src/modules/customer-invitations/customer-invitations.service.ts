import crypto from "crypto";
import { CustomerInvitationStatus, Prisma } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../infrastructure/database/prisma";
import logger from "../../infrastructure/logger/logger";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { decrypt, encrypt } from "../whatsapp/utils/encryption";
import { normalizePhone as normalizeWhatsAppPhone } from "../whatsapp/utils/phone";
import { whatsappService } from "../whatsapp/whatsapp.service";

type CustomerInvitationActor = { userId: string; roles: string[] };

function fail(status: number, code: string, message: string): never {
  throw Object.assign(new Error(message), { status, code });
}

const hash = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const randomCode = () => `CUST-${Array.from({ length: 6 }, () => alphabet[crypto.randomInt(alphabet.length)]).join("")}`;
const randomToken = () => crypto.randomBytes(32).toString("hex");
const isAdmin = (roles: string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
const normalizedEmail = (email?: string | null) => email?.trim().toLowerCase() || null;

const publicAppUrl = () => process.env.PUBLIC_APP_URL || env.APP_PUBLIC_URL;

const assertInvitationUrlConfigured = () => {
  if (!publicAppUrl()) {
    fail(503, "CUSTOMER_INVITATION_URL_NOT_CONFIGURED", "Customer invitation links are not configured.");
  }
};

export const normalizeCustomerMobile = (mobile: string, countryCode = "+91") => {
  const compact = mobile.trim().replace(/[\s().-]/g, "");
  const digits = compact.replace(/^\+/, "").replace(/^00/, "");
  const normalizedCountryCode = countryCode.startsWith("+") ? countryCode : `+${countryCode}`;
  const canonical = compact.startsWith("+") || compact.startsWith("00")
    ? `+${digits}`
    : /^91\d{10}$/.test(digits) ? `+${digits}` : compact;
  return normalizeWhatsAppPhone(canonical, normalizedCountryCode);
};

const invitationUrl = (code: string, token: string) => {
  const publicUrl = publicAppUrl();
  if (!publicUrl) return fail(503, "CUSTOMER_INVITATION_URL_NOT_CONFIGURED", "Customer invitation links are not configured.");
  return `${publicUrl.replace(/\/+$/, "")}/customer/invite/${encodeURIComponent(code)}?token=${encodeURIComponent(token)}`;
};

const invitationResponse = (invitation: any, includeUrl = true) => {
  const { inviteCodeHash: _codeHash, inviteTokenHash: _tokenHash, inviteCodeEncrypted, inviteTokenEncrypted, ...safe } = invitation;
  const inviteCode = decrypt(inviteCodeEncrypted);
  const inviteToken = decrypt(inviteTokenEncrypted);
  return {
    ...safe,
    inviteCode,
    ...(includeUrl ? { inviteUrl: invitationUrl(inviteCode, inviteToken) } : {}),
  };
};

const invitationExpiryFilter = (now: Date) => ({
  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
});

async function assertSalonAccess(salonId: string, actor: CustomerInvitationActor) {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: {
      id: true,
      name: true,
      ownerId: true,
      parentId: true,
      isActive: true,
      owner: { select: { firstName: true } },
      parent: { select: { isActive: true, ownerId: true } },
      images: { take: 1, select: { url: true } },
    },
  });
  if (!salon || !salon.isActive || (salon.parentId && !salon.parent?.isActive)) {
    fail(404, "SALON_NOT_FOUND", "Salon not found or inactive.");
  }
  if (!isAdmin(actor.roles) && !await hasSalonPermission(salon.id, actor.userId, actor.roles)) {
    fail(403, "SALON_ACCESS_DENIED", "You do not have permission to manage invitations for this salon.");
  }
  return salon;
}

async function assertInvitationAccess(actor: CustomerInvitationActor, salonId: string) {
  await assertSalonAccess(salonId, actor);
}

async function resolveInvitation(
  inviteCode: string,
  inviteToken?: string,
  contacts?: { mobile?: string; email?: string; countryCode?: string },
) {
  const normalizedCode = inviteCode.trim().toUpperCase();
  const invitation = await prisma.customerInvitation.findUnique({
    where: { inviteCodeHash: hash(normalizedCode) },
    include: {
      salon: { select: { id: true, name: true, ownerId: true, parentId: true, isActive: true, parent: { select: { isActive: true } }, images: { take: 1, select: { url: true } } } },
    },
  });
  if (!invitation) fail(404, "CUSTOMER_INVITATION_NOT_FOUND", "This invitation is invalid or unavailable.");
  if (inviteToken && hash(inviteToken) !== invitation.inviteTokenHash) {
    fail(404, "CUSTOMER_INVITATION_NOT_FOUND", "This invitation is invalid or unavailable.");
  }
  const now = new Date();
  if (invitation.status === "PENDING" && invitation.expiresAt && invitation.expiresAt <= now) {
    await prisma.customerInvitation.updateMany({
      where: { id: invitation.id, status: "PENDING", expiresAt: { lte: now } },
      data: { status: "EXPIRED" },
    });
    fail(410, "CUSTOMER_INVITATION_EXPIRED", "This invitation has expired.");
  }
  if (invitation.status === "EXPIRED") fail(410, "CUSTOMER_INVITATION_EXPIRED", "This invitation has expired.");
  if (invitation.status === "REVOKED") fail(410, "CUSTOMER_INVITATION_REVOKED", "This invitation has been revoked.");
  if (invitation.status === "ACCEPTED") fail(409, "CUSTOMER_INVITATION_ACCEPTED", "This invitation has already been accepted.");
  if (!invitation.salon.isActive || (invitation.salon.parentId && !invitation.salon.parent?.isActive)) {
    fail(410, "CUSTOMER_INVITATION_SALON_INACTIVE", "This invitation is no longer available.");
  }
  if (contacts?.mobile && invitation.mobile
    && normalizeCustomerMobile(contacts.mobile, contacts.countryCode) !== invitation.mobile) {
    fail(400, "CUSTOMER_INVITATION_MOBILE_MISMATCH", "The mobile number does not match this invitation.");
  }
  if (contacts?.email && invitation.email
    && normalizedEmail(contacts.email) !== invitation.email) {
    fail(400, "CUSTOMER_INVITATION_EMAIL_MISMATCH", "The email does not match this invitation.");
  }
  return invitation;
}

async function listSalonIds(actor: CustomerInvitationActor, requestedSalonId?: string) {
  if (requestedSalonId) {
    await assertSalonAccess(requestedSalonId, actor);
    return [requestedSalonId];
  }
  if (isAdmin(actor.roles)) {
    const salons = await prisma.salon.findMany({ where: { isActive: true }, select: { id: true } });
    return salons.map(({ id }) => id);
  }
  const salons = actor.roles.includes("VENDOR")
    ? await prisma.salon.findMany({
      where: { OR: [{ ownerId: actor.userId }, { parent: { ownerId: actor.userId } }], isActive: true },
      select: { id: true },
    })
    : await prisma.salon.findMany({
      where: { isActive: true, staff: { some: { userId: actor.userId, isActive: true } } },
      select: { id: true },
    });
  const accessible: string[] = [];
  for (const { id } of salons) {
    if (await hasSalonPermission(id, actor.userId, actor.roles)) accessible.push(id);
  }
  return accessible;
}

async function sendInvitationWhatsApp(
  actor: CustomerInvitationActor,
  salon: { id: string; name: string; ownerId: string },
  invitation: any,
  payload: { sendWhatsApp?: boolean; whatsAppConnectionId?: string; whatsAppTemplateId?: string },
  inviteUrl: string,
) {
  if (!payload.sendWhatsApp) return undefined;
  if (!invitation.mobile) return { status: "NOT_SENT", reason: "INVITATION_MOBILE_REQUIRED" };
  if (!payload.whatsAppTemplateId) return { status: "NOT_SENT", reason: "APPROVED_TEMPLATE_REQUIRED" };
  if (!isAdmin(actor.roles) && actor.userId !== salon.ownerId) {
    return { status: "NOT_SENT", reason: "WHATSAPP_OWNER_CONTEXT_REQUIRED" };
  }
  try {
    const mobile = normalizeCustomerMobile(invitation.mobile);
    const [contact, connection, template] = await Promise.all([
      prisma.whatsAppContact.findFirst({
        where: {
          vendorId: salon.ownerId,
          salonId: salon.id,
          normalizedPhoneNumber: mobile,
          status: "ACTIVE",
          optInStatus: "OPTED_IN",
        },
        select: { id: true },
      }),
      prisma.whatsAppConnection.findFirst({
        where: {
          ...(payload.whatsAppConnectionId ? { id: payload.whatsAppConnectionId } : {}),
          vendorId: salon.ownerId,
          salonId: salon.id,
          status: "CONNECTED",
        },
        select: { id: true },
      }),
      prisma.whatsAppTemplate.findFirst({
        where: {
          id: payload.whatsAppTemplateId,
          salonId: salon.id,
          status: "APPROVED",
          providerStatus: "APPROVED",
          OR: [{ vendorId: salon.ownerId }, { vendorId: null }],
        },
        select: { id: true, body: true },
      }),
    ]);
    if (!contact) return { status: "NOT_SENT", reason: "WHATSAPP_OPT_IN_REQUIRED" };
    if (!connection) return { status: "NOT_SENT", reason: "WHATSAPP_CONNECTION_UNAVAILABLE" };
    if (!template) return { status: "NOT_SENT", reason: "APPROVED_TEMPLATE_REQUIRED" };

    const highestVariable = Math.max(0, ...[...template.body.matchAll(/{{(\d+)}}/g)].map((match) => Number(match[1])));
    const values = highestVariable === 1
      ? [inviteUrl]
      : highestVariable === 2
        ? [salon.name, inviteUrl]
        : [invitation.customerName || "Customer", salon.name, inviteUrl];
    await whatsappService.sendMessage(actor.userId, actor.roles, {
      connectionId: connection.id,
      contactId: contact.id,
      messageType: "TEMPLATE",
      templateId: template.id,
      variables: values,
    }, `customer-invitation:${invitation.id}:${invitation.updatedAt.toISOString()}`);
    return { status: "QUEUED" };
  } catch (error) {
    logger.warn("customer_invitation_whatsapp_failed", {
      invitationId: invitation.id,
      salonId: salon.id,
      errorName: error instanceof Error ? error.name : undefined,
      code: typeof error === "object" && error && "code" in error ? String(error.code) : undefined,
    });
    return { status: "FAILED", reason: "WHATSAPP_DELIVERY_FAILED" };
  }
}

export const customerInvitationsService = {
  async generateInvitation(actor: CustomerInvitationActor, payload: any) {
    assertInvitationUrlConfigured();
    const salon = await assertSalonAccess(payload.salonId, actor);
    const mobile = payload.mobile ? normalizeCustomerMobile(payload.mobile) : null;
    const email = normalizedEmail(payload.email);
    const expiresAt = payload.expiresAt ?? null;
    const now = new Date();

    await prisma.customerInvitation.updateMany({
      where: { salonId: salon.id, status: "PENDING", expiresAt: { lte: now } },
      data: { status: "EXPIRED" },
    });

    const contactFilters = [
      ...(mobile ? [{ mobile }] : []),
      ...(email ? [{ email }] : []),
    ];
    if (contactFilters.length) {
      const activeDuplicate = await prisma.customerInvitation.findFirst({
        where: {
          salonId: salon.id,
          status: "PENDING",
          AND: [invitationExpiryFilter(now), { OR: contactFilters }],
        },
        select: { id: true },
      });
      if (activeDuplicate) {
        fail(409, "CUSTOMER_INVITATION_ALREADY_ACTIVE", "An active invitation already exists for these contact details.");
      }
    }

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const inviteCode = randomCode();
      const inviteToken = randomToken();
      try {
        const invitation = await prisma.$transaction(async (tx) => {
          const created = await tx.customerInvitation.create({
            data: {
              salonId: salon.id,
              customerName: payload.customerName?.trim() || null,
              mobile,
              email,
              inviteCodeHash: hash(inviteCode),
              inviteCodeEncrypted: encrypt(inviteCode),
              inviteTokenHash: hash(inviteToken),
              inviteTokenEncrypted: encrypt(inviteToken),
              invitedById: actor.userId,
              expiresAt,
            },
          });
          await tx.subscriptionAuditLog.create({
            data: {
              actorId: actor.userId,
              vendorId: salon.ownerId,
              action: "CUSTOMER_INVITATION_GENERATED",
              targetType: "CUSTOMER_INVITATION",
              targetId: created.id,
              details: { salonId: salon.id, expiresAt },
            },
          });
          return created;
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        const inviteUrl = invitationUrl(inviteCode, inviteToken);
        const whatsApp = await sendInvitationWhatsApp(
          actor,
          salon,
          invitation,
          payload,
          inviteUrl,
        );
        return {
          ...invitationResponse(invitation),
          salonId: salon.id,
          ...(whatsApp ? { whatsApp } : {}),
        };
      } catch (error) {
        const known = error as { code?: string; meta?: { target?: string | string[] } };
        const target = known?.meta?.target;
        const codeCollision = known?.code === "P2002" && (
          Array.isArray(target)
            ? target.some((field) => ["inviteCodeHash", "inviteTokenHash"].includes(field))
            : typeof target === "string" && /inviteCodeHash|inviteTokenHash/.test(target)
        );
        if (codeCollision) continue;
        if (known?.code === "P2034") {
          if (contactFilters.length) {
            const duplicate = await prisma.customerInvitation.findFirst({
              where: {
                salonId: salon.id,
                status: "PENDING",
                AND: [invitationExpiryFilter(new Date()), { OR: contactFilters }],
              },
              select: { id: true },
            });
            if (duplicate) fail(409, "CUSTOMER_INVITATION_ALREADY_ACTIVE", "An active invitation already exists for these contact details.");
          }
          continue;
        }
        throw error;
      }
    }
    fail(503, "CUSTOMER_INVITATION_CODE_UNAVAILABLE", "Unable to generate an invitation code. Please try again.");
  },

  async validateInvitation(inviteCode: string, inviteToken?: string, contacts?: { mobile?: string; email?: string }) {
    const invitation = await resolveInvitation(inviteCode, inviteToken, contacts);
    return {
      valid: true,
      salon: {
        id: invitation.salon.id,
        name: invitation.salon.name,
        logo: invitation.salon.images[0]?.url ?? null,
      },
      invitation: {
        inviteCode: decrypt(invitation.inviteCodeEncrypted),
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
    };
  },

  async validateInvitationForRegistration(
    inviteCode: string,
    inviteToken: string | undefined,
    details: { email: string; mobile: string; countryCode: string; vendorId?: string; branchId?: string },
  ) {
    const invitation = await resolveInvitation(inviteCode, inviteToken, {
      email: details.email,
      mobile: details.mobile,
      countryCode: details.countryCode,
    });
    const salon = await prisma.salon.findUnique({
      where: { id: invitation.salonId },
      select: { id: true, ownerId: true, parentId: true, parent: { select: { ownerId: true } } },
    });
    if (!salon) fail(410, "CUSTOMER_INVITATION_SALON_INACTIVE", "This invitation is no longer available.");
    const ownerId = salon.parent?.ownerId ?? salon.ownerId;
    if (details.vendorId && details.vendorId !== ownerId) {
      fail(400, "CUSTOMER_INVITATION_SALON_MISMATCH", "The selected salon does not match this invitation.");
    }
    if (details.branchId && details.branchId !== invitation.salonId) {
      fail(400, "CUSTOMER_INVITATION_SALON_MISMATCH", "The selected branch does not match this invitation.");
    }
    return { id: invitation.id, salonId: invitation.salonId, ownerId };
  },

  async linkRegistrationToInvitation(
    tx: Prisma.TransactionClient,
    invitationId: string,
    customerId: string,
  ) {
    const now = new Date();
    const updated = await tx.customerInvitation.updateMany({
      where: {
        id: invitationId,
        status: "PENDING",
        customerId: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: { customerId },
    });
    if (updated.count !== 1) {
      fail(409, "CUSTOMER_INVITATION_UNAVAILABLE", "This invitation has already been used or is no longer active.");
    }
  },

  async acceptRegistrationInvitations(tx: Prisma.TransactionClient, customerId: string) {
    const now = new Date();
    await tx.customerInvitation.updateMany({
      where: { customerId, status: "PENDING", expiresAt: { lte: now } },
      data: { status: "EXPIRED" },
    });
    const invitations = await tx.customerInvitation.findMany({
      where: {
        customerId,
        status: "PENDING",
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        salon: { isActive: true, OR: [{ parentId: null }, { parent: { isActive: true } }] },
      },
      select: { id: true, salonId: true, salon: { select: { ownerId: true } } },
    });
    let acceptedCount = 0;
    for (const invitation of invitations) {
      const acceptedAt = new Date();
      const changed = await tx.customerInvitation.updateMany({
        where: {
          id: invitation.id,
          customerId,
          status: "PENDING",
          OR: [{ expiresAt: null }, { expiresAt: { gt: acceptedAt } }],
        },
        data: { status: "ACCEPTED", acceptedAt },
      });
      if (changed.count !== 1) continue;
      await tx.salonCustomer.upsert({
        where: { salonId_userId: { salonId: invitation.salonId, userId: customerId } },
        update: {},
        create: { salonId: invitation.salonId, userId: customerId },
      });
      await tx.subscriptionAuditLog.create({
        data: {
          actorId: customerId,
          vendorId: invitation.salon.ownerId,
          action: "CUSTOMER_INVITATION_ACCEPTED",
          targetType: "CUSTOMER_INVITATION",
          targetId: invitation.id,
          details: { salonId: invitation.salonId, acceptedDuringOtpVerification: true },
        },
      });
      acceptedCount += 1;
    }
    return acceptedCount;
  },

  async listInvitations(actor: CustomerInvitationActor, query: any) {
    const salonIds = await listSalonIds(actor, query.salonId);
    const now = new Date();
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 20);
    const skip = (page - 1) * limit;
    await prisma.customerInvitation.updateMany({
      where: { salonId: { in: salonIds }, status: "PENDING", expiresAt: { lte: now } },
      data: { status: "EXPIRED" },
    });
    const search = query.search?.trim();
    const where: Prisma.CustomerInvitationWhereInput = {
      salonId: { in: salonIds },
      ...(query.status ? { status: query.status as CustomerInvitationStatus } : {}),
      ...(search ? {
        OR: [
          { customerName: { contains: search, mode: "insensitive" } },
          { mobile: { contains: search } },
          { email: { contains: search, mode: "insensitive" } },
        ],
      } : {}),
    };
    const [invitations, total] = await Promise.all([
      prisma.customerInvitation.findMany({
        where,
        include: {
          salon: { select: { id: true, name: true } },
          customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take: limit,
      }),
      prisma.customerInvitation.count({ where }),
    ]);
    return {
      invitations: invitations.map((invitation) => invitationResponse(invitation)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  },

  async acceptInvitation(actor: CustomerInvitationActor, inviteCode: string, inviteToken?: string) {
    const invitation = await resolveInvitation(inviteCode, inviteToken);
    const customer = await prisma.user.findUnique({
      where: { id: actor.userId },
      select: { id: true, email: true, phone: true, countryCode: true },
    });
    if (!customer) fail(404, "CUSTOMER_NOT_FOUND", "Customer account not found.");
    if (invitation.customerId && invitation.customerId !== customer.id) {
      fail(409, "CUSTOMER_INVITATION_UNAVAILABLE", "This invitation is no longer available.");
    }
    if (invitation.mobile && normalizeCustomerMobile(customer.phone, customer.countryCode) !== invitation.mobile) {
      fail(403, "CUSTOMER_INVITATION_MOBILE_MISMATCH", "Your account mobile number does not match this invitation.");
    }
    if (invitation.email && normalizedEmail(customer.email) !== invitation.email) {
      fail(403, "CUSTOMER_INVITATION_EMAIL_MISMATCH", "Your account email does not match this invitation.");
    }

    const alreadyLinked = await prisma.salonCustomer.findUnique({
      where: { salonId_userId: { salonId: invitation.salonId, userId: customer.id } },
      select: { id: true },
    });
    try {
      await prisma.$transaction(async (tx) => {
        const now = new Date();
        const claimed = await tx.customerInvitation.updateMany({
          where: {
            id: invitation.id,
            status: "PENDING",
            ...(invitation.customerId ? { customerId: customer.id } : { customerId: null }),
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          data: { status: "ACCEPTED", customerId: customer.id, acceptedAt: now },
        });
        if (claimed.count !== 1) {
          fail(409, "CUSTOMER_INVITATION_UNAVAILABLE", "This invitation has already been accepted or is no longer active.");
        }
        await tx.salonCustomer.upsert({
          where: { salonId_userId: { salonId: invitation.salonId, userId: customer.id } },
          update: {},
          create: { salonId: invitation.salonId, userId: customer.id },
        });
        await tx.subscriptionAuditLog.create({
          data: {
            actorId: customer.id,
            vendorId: invitation.salon.ownerId,
            action: "CUSTOMER_INVITATION_ACCEPTED",
            targetType: "CUSTOMER_INVITATION",
            targetId: invitation.id,
            details: { salonId: invitation.salonId },
          },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if ((error as { code?: string })?.code === "P2034") {
        fail(409, "CUSTOMER_INVITATION_UNAVAILABLE", "This invitation has already been accepted or is no longer active.");
      }
      throw error;
    }
    return {
      invitationId: invitation.id,
      status: "ACCEPTED",
      acceptedAt: new Date(),
      salon: { id: invitation.salon.id, name: invitation.salon.name, logo: invitation.salon.images[0]?.url ?? null },
      customer: { id: customer.id },
      alreadyLinked: Boolean(alreadyLinked),
    };
  },

  async resendInvitation(actor: CustomerInvitationActor, invitationId: string) {
    assertInvitationUrlConfigured();
    const invitation = await prisma.customerInvitation.findUnique({
      where: { id: invitationId },
      include: { salon: { select: { id: true, name: true, ownerId: true, isActive: true, parentId: true, parent: { select: { isActive: true } } } } },
    });
    if (!invitation) fail(404, "CUSTOMER_INVITATION_NOT_FOUND", "Invitation not found.");
    await assertInvitationAccess(actor, invitation.salonId);
    if (invitation.status === "ACCEPTED") fail(409, "CUSTOMER_INVITATION_ACCEPTED", "An accepted invitation cannot be resent.");
    if (invitation.status === "REVOKED") fail(409, "CUSTOMER_INVITATION_REVOKED", "A revoked invitation cannot be resent.");
    const now = new Date();
    if (invitation.status === "EXPIRED" || (invitation.expiresAt && invitation.expiresAt <= now)) {
      if (invitation.status === "PENDING") {
        await prisma.customerInvitation.updateMany({
          where: { id: invitation.id, status: "PENDING", expiresAt: { lte: now } },
          data: { status: "EXPIRED" },
        });
      }
      fail(410, "CUSTOMER_INVITATION_EXPIRED", "An expired invitation cannot be resent. Generate a new invitation.");
    }
    const inviteToken = randomToken();
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.customerInvitation.updateMany({
        where: { id: invitation.id, status: "PENDING", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        data: { inviteTokenHash: hash(inviteToken), inviteTokenEncrypted: encrypt(inviteToken) },
      });
      if (changed.count !== 1) fail(409, "CUSTOMER_INVITATION_UNAVAILABLE", "This invitation is no longer active.");
      await tx.subscriptionAuditLog.create({
        data: {
          actorId: actor.userId,
          vendorId: invitation.salon.ownerId,
          action: "CUSTOMER_INVITATION_RESENT",
          targetType: "CUSTOMER_INVITATION",
          targetId: invitation.id,
        },
      });
      return tx.customerInvitation.findUniqueOrThrow({ where: { id: invitation.id } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return invitationResponse(updated);
  },

  async revokeInvitation(actor: CustomerInvitationActor, invitationId: string) {
    const invitation = await prisma.customerInvitation.findUnique({
      where: { id: invitationId },
      include: { salon: { select: { ownerId: true } } },
    });
    if (!invitation) fail(404, "CUSTOMER_INVITATION_NOT_FOUND", "Invitation not found.");
    await assertInvitationAccess(actor, invitation.salonId);
    if (invitation.status !== "PENDING") fail(409, "CUSTOMER_INVITATION_NOT_PENDING", "Only pending invitations can be revoked.");
    const now = new Date();
    if (invitation.expiresAt && invitation.expiresAt <= now) {
      await prisma.customerInvitation.updateMany({
        where: { id: invitation.id, status: "PENDING", expiresAt: { lte: now } },
        data: { status: "EXPIRED" },
      });
      fail(410, "CUSTOMER_INVITATION_EXPIRED", "An expired invitation cannot be revoked.");
    }
    const updated = await prisma.$transaction(async (tx) => {
      const revokedAt = new Date();
      const changed = await tx.customerInvitation.updateMany({
        where: { id: invitation.id, status: "PENDING" },
        data: { status: "REVOKED" },
      });
      if (changed.count !== 1) fail(409, "CUSTOMER_INVITATION_NOT_PENDING", "Only pending invitations can be revoked.");
      await tx.subscriptionAuditLog.create({
        data: {
          actorId: actor.userId,
          vendorId: invitation.salon.ownerId,
          action: "CUSTOMER_INVITATION_REVOKED",
          targetType: "CUSTOMER_INVITATION",
          targetId: invitation.id,
          details: { revokedAt },
        },
      });
      return tx.customerInvitation.findUniqueOrThrow({ where: { id: invitation.id } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return invitationResponse(updated);
  },
};
