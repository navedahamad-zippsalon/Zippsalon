import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { prisma } from "../../infrastructure/database/prisma";
import { staffOnboardingSubmitSchema } from "../../validators/staff-onboarding";
import { addStaffService, publishStaffCreatedEvents } from "./staff.service";
import { isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import { encrypt, decrypt } from "../whatsapp/utils/encryption";
import { notificationService } from "../notification/notification.service";
import { sendMail } from "../delivery/smtp.service";
import logger from "../../infrastructure/logger/logger";
import { normalizePhone as normalizeWhatsAppPhone } from "../whatsapp/utils/phone";
import { whatsappService } from "../whatsapp/whatsapp.service";

type Actor = { userId: string; roles: string[]; salonId?: string };

const fail = (status: number, code: string, message: string): never => {
  throw { status, code, message };
};

const tokenHash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
const randomToken = () => crypto.randomBytes(32).toString("hex");
const INVITE_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const randomInviteCode = () => `ZIPP-${Array.from({ length: 6 }, () => INVITE_CODE_ALPHABET[crypto.randomInt(INVITE_CODE_ALPHABET.length)]).join("")}`;
const normalizedInviteCode = (code: string) => code.trim().toUpperCase();
const inviteCodeHash = (code: string) => tokenHash(normalizedInviteCode(code));
const invitationUrl = (token: string) => `${process.env.PUBLIC_APP_URL || process.env.APP_PUBLIC_URL || "https://zippsalon.com"}/staff/onboarding/${token}`;
const normalizePhone = (phone: string) => phone.replace(/[\s()-]/g, "");
const normalizeStaffWhatsAppPhone = (phone: string) => {
  const compact = normalizePhone(phone);
  const canonical = compact.startsWith("+")
    ? compact
    : compact.startsWith("91") && compact.length === 12
      ? `+${compact}`
      : `+91${compact.replace(/^0+/, "")}`;
  return normalizeWhatsAppPhone(canonical);
};
const whatsAppShareNumber = (phone: string) => {
  const raw = phone.trim().replace(/[\s()-]/g, "");
  const digits = raw.replace(/\D/g, "");
  return raw.startsWith("+") || digits.startsWith("91") && digits.length > 10
    ? digits
    : `91${digits.replace(/^0+/, "")}`;
};

const protectApplicationData = (value: any) => {
  const { bankAccountEncrypted: _untrustedMarker, ...data } = value ?? {};
  const accountNumber = data?.bankDetails?.accountNumber;
  if (!accountNumber || typeof accountNumber !== "string") return data;
  return {
    ...data,
    bankDetails: { ...data.bankDetails, accountNumber: { encryptedValue: encrypt(accountNumber) } },
  };
};

const exposeApplicationData = (value: any) => {
  const data = value ?? {};
  const encryptedAccount = data.bankDetails?.accountNumber?.encryptedValue;
  if (typeof encryptedAccount !== "string") return data;
  return {
    ...data,
    bankDetails: {
      ...data.bankDetails,
      accountNumber: decrypt(encryptedAccount),
    },
  };
};

const isInviteCodeConflict = (error: unknown) => {
  const knownError = error as { code?: string; meta?: { target?: string | string[] } };
  if (knownError?.code !== "P2002") return false;
  const target = knownError.meta?.target;
  return Array.isArray(target)
    ? target.includes("inviteCodeHash")
    : typeof target === "string" && target.includes("inviteCodeHash");
};

const publicInvitation = (invitation: any) => {
  const { tokenHash: _tokenHash, inviteCodeHash: _inviteCodeHash, inviteCodeEncrypted, ...safeInvitation } = invitation;
  return {
    ...safeInvitation,
    ...(safeInvitation.draft ? { draft: { ...safeInvitation.draft, data: exposeApplicationData(safeInvitation.draft.data) } } : {}),
    inviteCode: inviteCodeEncrypted ? decrypt(inviteCodeEncrypted) : null,
  };
};

const privateDocumentDirectory = () =>
  path.resolve(process.env.STAFF_DOCUMENT_STORAGE_DIR || path.join(process.cwd(), "private", "staff-documents"));

async function assertInvitationSalonAccess(actor: Actor, salonId: string) {
  const admin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { id: true, parentId: true, ownerId: true, parent: { select: { ownerId: true } }, isActive: true },
  });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  if (!admin) {
    const vendorOwner = actor.roles.includes("VENDOR")
      && (salon.ownerId === actor.userId || salon.parent?.ownerId === actor.userId);
    const staffMember = actor.roles.includes("STAFF") && Boolean(await prisma.salonStaff.findFirst({
      where: { userId: actor.userId, salonId, isActive: true },
      select: { id: true },
    }));
    if (!vendorOwner && !staffMember) {
      fail(403, "STAFF_INVITATION_ACCESS_DENIED", "You do not have access to this salon.");
    }
  }
  return salon;
}

async function assertStaffApplicationAccess(actor: Actor, salonId: string) {
  const isAdmin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { id: true, ownerId: true },
  });
  if (!salon) return fail(404, "SALON_NOT_FOUND", "Salon not found.");
  if (!isAdmin && (!actor.roles.includes("VENDOR") || salon.ownerId !== actor.userId)) {
    fail(403, "STAFF_APPLICATION_ACCESS_DENIED", "Only the salon owner or an authorized administrator can review staff applications.");
  }
  return salon;
}

async function resolvePublicInvitation(token: string, options: { allowSubmittedApplication?: boolean } = {}) {
  const now = new Date();
  const normalizedCode = normalizedInviteCode(token);
  const isCode = /^ZIPP-[A-Z0-9]{6}$/.test(normalizedCode);
  const invitation = await prisma.staffInvitation.findUnique({
    where: isCode ? { inviteCodeHash: inviteCodeHash(normalizedCode) } : { tokenHash: tokenHash(token) },
    include: {
      salon: {
        include: {
          address: true,
          images: { take: 1 },
          contacts: true,
          branches: { where: { isActive: true }, select: { id: true, name: true } },
        },
      },
      branch: { select: { id: true, name: true, isActive: true } },
      draft: true,
      application: {
        select: {
          id: true,
          status: true,
          staffId: true,
          submittedAt: true,
          reviewedAt: true,
          approvedAt: true,
          rejectedAt: true,
          rejectionReason: true,
          changesRequestedReason: true,
        },
      },
    },
  });
  if (!invitation) throw { status: 404, code: "STAFF_INVITATION_NOT_FOUND", message: "The invitation link is invalid." };
  if (invitation.status === "REVOKED" || invitation.revokedAt) fail(410, "STAFF_INVITATION_REVOKED", "This invitation has been revoked.");
  const isReviewableStatus = ["SUBMITTED", "PENDING_APPROVAL", "APPROVED", "REJECTED"].includes(invitation.application?.status ?? "");
  if (invitation.status === "COMPLETED" && invitation.application?.status !== "CHANGES_REQUESTED"
    && !(options.allowSubmittedApplication && isReviewableStatus)) {
    fail(409, "STAFF_INVITATION_COMPLETED", "This application has been submitted and is awaiting salon review.");
  }
  if ((invitation.expiresAt <= now || invitation.status === "EXPIRED")
    && invitation.application?.status !== "CHANGES_REQUESTED"
    && !(options.allowSubmittedApplication && isReviewableStatus)) {
    if (invitation.status !== "EXPIRED") {
      await prisma.staffInvitation.update({ where: { id: invitation.id }, data: { status: "EXPIRED" } });
    }
    fail(410, "STAFF_INVITATION_EXPIRED", "This invitation has expired.");
  }
  if (!invitation.salon.isActive) fail(410, "STAFF_INVITATION_SALON_INACTIVE", "This invitation is unavailable.");
  if (invitation.branchId && (!invitation.branch || !invitation.branch.isActive)) {
    fail(410, "STAFF_INVITATION_BRANCH_INACTIVE", "The linked branch is inactive.");
  }
  return invitation;
}

export const staffOnboardingService = {
  async generateInvitation(actor: Actor, payload: any) {
    const admin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
    const vendor = actor.roles.includes("VENDOR");
    const staff = actor.roles.includes("STAFF") && !admin && !vendor;
    let salon;
    if (admin || vendor) {
      salon = await prisma.salon.findFirst({
        where: {
          parentId: null,
          isActive: true,
          ...(admin ? (payload.salonId ? { id: payload.salonId } : {}) : { ownerId: actor.userId, ...(payload.salonId ? { id: payload.salonId } : {}) }),
        },
        select: { id: true, name: true, ownerId: true },
        orderBy: { createdAt: "asc" },
      });
    } else if (staff) {
      const membershipSalonId = payload.salonId ?? actor.salonId;
      if (!membershipSalonId) fail(403, "STAFF_INVITATION_ACCESS_DENIED", "You do not have access to this salon.");
      const membership = await prisma.salonStaff.findFirst({
        where: { userId: actor.userId, salonId: membershipSalonId, isActive: true },
        select: { salon: { select: { id: true, parentId: true } } },
      });
      if (!membership) return fail(403, "STAFF_INVITATION_ACCESS_DENIED", "You do not have access to this salon.");
      const rootSalonId = membership.salon.parentId ?? membership.salon.id;
      const rootMembership = await prisma.salonStaff.findFirst({
        where: { userId: actor.userId, salonId: rootSalonId, isActive: true },
        select: { id: true },
      });
      if (!rootMembership) return fail(403, "STAFF_INVITATION_ACCESS_DENIED", "You do not have access to this salon.");
      salon = await prisma.salon.findUnique({
        where: { id: rootSalonId },
        select: { id: true, name: true, ownerId: true },
      });
    } else {
      fail(403, "STAFF_INVITATION_ACCESS_DENIED", "You do not have access to generate staff invitations.");
    }
    if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
    await assertInvitationSalonAccess(actor, salon.id);

    if (payload.branchId) {
      const branch = await prisma.salon.findUnique({ where: { id: payload.branchId }, select: { id: true, parentId: true, isActive: true } });
      if (!branch || branch.parentId !== salon.id || !branch.isActive) fail(400, "INVALID_STAFF_INVITATION_BRANCH", "The branch does not belong to this salon.");
      if (staff) await assertInvitationSalonAccess(actor, payload.branchId);
    }

    const expiresAt = new Date(Date.now() + (payload.expiresInHours ?? 72) * 60 * 60 * 1000);
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const inviteCode = randomInviteCode();
      const codeHash = inviteCodeHash(inviteCode);
      if (await prisma.staffInvitation.findUnique({ where: { inviteCodeHash: codeHash }, select: { id: true } })) continue;
      const token = randomToken();
      try {
        const invitation = await prisma.$transaction(async (tx) => {
          const created = await tx.staffInvitation.create({
            data: {
              salonId: salon.id,
              branchId: payload.branchId ?? null,
              invitedById: actor.userId,
              staffName: payload.staffName?.trim() || null,
              staffEmail: payload.email?.trim().toLowerCase() || null,
              staffPhone: payload.phone ? normalizePhone(payload.phone) : null,
              designation: payload.designation?.trim() || null,
              tokenHash: tokenHash(token),
              inviteCodeHash: codeHash,
              inviteCodeEncrypted: encrypt(inviteCode),
              expiresAt,
              status: "PENDING",
            },
          });
          await tx.subscriptionAuditLog.create({
            data: {
              actorId: actor.userId,
              vendorId: salon.ownerId,
              action: "STAFF_INVITATION_GENERATED",
              targetType: "STAFF_INVITATION",
              targetId: created.id,
              details: { branchId: created.branchId, expiresAt },
            },
          });
          return created;
        });
        const url = invitationUrl(token);
        const delivery = await this.deliverInvitation(
          actor,
          salon,
          invitation.id,
          invitation.staffEmail,
          invitation.staffPhone,
          invitation.staffName,
          url,
          inviteCode,
          payload,
        );
        return {
          invitationId: invitation.id,
          invitationUrl: url,
          inviteCode,
          status: invitation.status,
          expiresAt,
          delivery,
        };
      } catch (error) {
        if (isInviteCodeConflict(error)) continue;
        throw error;
      }
    }
    fail(503, "INVITATION_CODE_UNAVAILABLE", "Unable to generate an invitation code. Please try again.");
  },

  async listInvitations(actor: Actor, query: any) {
    const admin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
    const vendor = actor.roles.includes("VENDOR");
    let branchScope: string | undefined;
    const ownedSalons = await prisma.salon.findMany({
      where: admin || vendor
        ? { parentId: null, ...(admin ? {} : { ownerId: actor.userId }) }
        : { id: actor.salonId, isActive: true },
      select: { id: true },
    });
    let salonIds = ownedSalons.map((item) => item.id);
    if (!admin && !vendor && salonIds.length) {
      const location = await prisma.salon.findUnique({
        where: { id: salonIds[0] },
        select: { id: true, parentId: true },
      });
      if (!location) salonIds = [];
      else if (location.parentId) {
        branchScope = location.id;
        salonIds = [location.parentId];
        await assertInvitationSalonAccess(actor, location.parentId);
        await assertInvitationSalonAccess(actor, location.id);
      } else {
        await assertInvitationSalonAccess(actor, location.id);
      }
    }
    const now = new Date();
    await prisma.staffInvitation.updateMany({
      where: {
        salonId: { in: salonIds },
        ...(branchScope ? { branchId: branchScope } : {}),
        status: { in: ["PENDING", "IN_PROGRESS"] },
        expiresAt: { lte: now },
      },
      data: { status: "EXPIRED" },
    });
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const where: any = {
      salonId: { in: salonIds },
      ...(query.status ? { status: query.status } : {}),
      ...(branchScope ? { branchId: branchScope } : query.branchId ? { branchId: query.branchId } : {}),
      ...(query.search ? { OR: [
        { staffName: { contains: query.search, mode: "insensitive" } },
        { staffEmail: { contains: query.search, mode: "insensitive" } },
        { staffPhone: { contains: query.search, mode: "insensitive" } },
      ] } : {}),
      ...(query.dateFrom || query.dateTo ? { createdAt: {
        ...(query.dateFrom ? { gte: new Date(`${query.dateFrom}T00:00:00.000Z`) } : {}),
        ...(query.dateTo ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) } : {}),
      } } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.staffInvitation.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          salon: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true } },
          application: { select: { status: true } },
        },
      }),
      prisma.staffInvitation.count({ where }),
    ]);
    return { items: items.map(publicInvitation), pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
  },

  async getInvitation(actor: Actor, invitationId: string) {
    const invitation = await prisma.staffInvitation.findUnique({
      where: { id: invitationId },
      include: {
        salon: { select: { id: true, name: true, ownerId: true } },
        branch: { select: { id: true, name: true } },
        draft: true,
        application: { select: { status: true } },
      },
    });
    if (!invitation) throw { status: 404, code: "STAFF_INVITATION_NOT_FOUND", message: "Invitation not found." };
    await assertInvitationSalonAccess(actor, invitation.salonId);
    if (invitation.branchId) await assertInvitationSalonAccess(actor, invitation.branchId);
    const result = publicInvitation(invitation);
    const canReviewApplication = actor.roles.includes("ADMIN")
      || actor.roles.includes("SUPER_ADMIN")
      || (actor.roles.includes("VENDOR") && invitation.salon.ownerId === actor.userId);
    if (!canReviewApplication && result.draft?.data?.bankDetails?.accountNumber) {
      result.draft.data.bankDetails.accountNumber = `****${String(result.draft.data.bankDetails.accountNumber).slice(-4)}`;
    }
    return result;
  },

  async resendInvitation(actor: Actor, invitationId: string, options: { sendEmail?: boolean; sendWhatsApp?: boolean; whatsAppConnectionId?: string; whatsAppTemplateId?: string } = {}) {
    const invitation = await prisma.staffInvitation.findUnique({ where: { id: invitationId }, include: { salon: { select: { id: true, name: true, ownerId: true } } } });
    if (!invitation) throw { status: 404, code: "STAFF_INVITATION_NOT_FOUND", message: "Invitation not found." };
    await assertInvitationSalonAccess(actor, invitation.salonId);
    if (invitation.branchId) await assertInvitationSalonAccess(actor, invitation.branchId);
    if (invitation.status === "COMPLETED") fail(409, "STAFF_INVITATION_COMPLETED", "A completed invitation cannot be resent.");
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const inviteCode = randomInviteCode();
      const codeHash = inviteCodeHash(inviteCode);
      if (await prisma.staffInvitation.findUnique({ where: { inviteCodeHash: codeHash }, select: { id: true } })) continue;
      const token = randomToken();
      try {
        const updated = await prisma.$transaction(async (tx) => {
          const row = await tx.staffInvitation.update({
            where: { id: invitationId },
            data: {
              tokenHash: tokenHash(token),
              inviteCodeHash: codeHash,
              inviteCodeEncrypted: encrypt(inviteCode),
              status: "PENDING",
              expiresAt,
              revokedAt: null,
              submittedAt: null,
            },
          });
          await tx.subscriptionAuditLog.create({
            data: { actorId: actor.userId, vendorId: invitation.salon.ownerId, action: "STAFF_INVITATION_RESENT", targetType: "STAFF_INVITATION", targetId: invitationId, details: { expiresAt } },
          });
          return row;
        });
        const url = invitationUrl(token);
        const delivery = await this.deliverInvitation(
          actor,
          invitation.salon,
          invitation.id,
          invitation.staffEmail,
          invitation.staffPhone,
          invitation.staffName,
          url,
          inviteCode,
          options,
        );
        return {
          invitationId: updated.id,
          invitationUrl: url,
          inviteCode,
          status: updated.status,
          expiresAt,
          delivery,
        };
      } catch (error) {
        if (isInviteCodeConflict(error)) continue;
        throw error;
      }
    }
    fail(503, "INVITATION_CODE_UNAVAILABLE", "Unable to generate an invitation code. Please try again.");
  },

  async deliverInvitation(
    actor: Actor,
    salon: { id: string; name: string; ownerId: string },
    invitationId: string,
    email: string | null,
    phone: string | null,
    staffName: string | null,
    url: string,
    inviteCode: string,
    options: { sendEmail?: boolean; sendWhatsApp?: boolean; whatsAppConnectionId?: string; whatsAppTemplateId?: string },
  ) {
    const message = `You are invited to join ${salon.name} on ZippSalon.\n\nComplete your staff application: ${url}\nInvitation code: ${inviteCode}`;
    let emailStatus: "NOT_REQUESTED" | "SENT" | "FAILED" = "NOT_REQUESTED";
    if (options.sendEmail && email) {
      try {
        await sendMail(
          { to: email, subject: `Staff invitation from ${salon.name}`, text: `Hello ${staffName || "there"},\n\n${message}` },
          { vendorId: salon.ownerId, salonId: salon.id },
        );
        emailStatus = "SENT";
      } catch (error) {
        emailStatus = "FAILED";
        logger.warn("staff_invitation_email_delivery_failed", {
          salonId: salon.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    let whatsApp: { status: string; reason?: string } = { status: "NOT_REQUESTED" };
    if (options.sendWhatsApp) {
      if (!phone) {
        whatsApp = { status: "NOT_SENT", reason: "INVITATION_MOBILE_REQUIRED" };
      } else if (!options.whatsAppTemplateId) {
        whatsApp = { status: "NOT_SENT", reason: "APPROVED_TEMPLATE_REQUIRED" };
      } else if (!actor.roles.includes("ADMIN") && !actor.roles.includes("SUPER_ADMIN") && actor.userId !== salon.ownerId) {
        whatsApp = { status: "NOT_SENT", reason: "WHATSAPP_OWNER_CONTEXT_REQUIRED" };
      } else {
        try {
          const normalizedPhone = normalizeStaffWhatsAppPhone(phone);
          const [contact, connection, template] = await Promise.all([
            prisma.whatsAppContact.findFirst({
              where: {
                vendorId: salon.ownerId,
                salonId: salon.id,
                normalizedPhoneNumber: normalizedPhone,
                status: "ACTIVE",
                optInStatus: "OPTED_IN",
              },
              select: { id: true },
            }),
            prisma.whatsAppConnection.findFirst({
              where: {
                ...(options.whatsAppConnectionId ? { id: options.whatsAppConnectionId } : {}),
                vendorId: salon.ownerId,
                salonId: salon.id,
                status: "CONNECTED",
              },
              select: { id: true },
            }),
            prisma.whatsAppTemplate.findFirst({
              where: {
                id: options.whatsAppTemplateId,
                salonId: salon.id,
                status: "APPROVED",
                providerStatus: "APPROVED",
                OR: [{ vendorId: salon.ownerId }, { vendorId: null }],
              },
              select: { id: true, body: true },
            }),
          ]);
          if (!contact) {
            whatsApp = { status: "NOT_SENT", reason: "WHATSAPP_OPT_IN_REQUIRED" };
          } else if (!connection) {
            whatsApp = { status: "NOT_SENT", reason: "WHATSAPP_CONNECTION_UNAVAILABLE" };
          } else if (!template) {
            whatsApp = { status: "NOT_SENT", reason: "APPROVED_TEMPLATE_REQUIRED" };
          } else {
            const highestVariable = Math.max(0, ...[...template.body.matchAll(/{{(\d+)}}/g)].map((match) => Number(match[1])));
            const values = highestVariable === 0
              ? []
              : highestVariable === 1
                ? [url]
                : highestVariable === 2
                  ? [salon.name, url]
                  : [staffName || "Staff member", salon.name, url, inviteCode].slice(0, highestVariable);
            await whatsappService.sendMessage(actor.userId, actor.roles, {
              connectionId: connection.id,
              contactId: contact.id,
              messageType: "TEMPLATE",
              templateId: template.id,
              variables: values,
            }, `staff-invitation:${invitationId}:${template.id}`);
            whatsApp = { status: "QUEUED" };
          }
        } catch (error) {
          whatsApp = { status: "FAILED", reason: "WHATSAPP_DELIVERY_FAILED" };
          logger.warn("staff_invitation_whatsapp_delivery_failed", {
            invitationId,
            salonId: salon.id,
            errorName: error instanceof Error ? error.name : undefined,
            code: typeof error === "object" && error && "code" in error ? String(error.code) : undefined,
          });
        }
      }
    }
    return {
      email: emailStatus,
      copyLink: url,
      whatsAppUrl: phone ? `https://wa.me/${whatsAppShareNumber(phone)}?text=${encodeURIComponent(message)}` : null,
      whatsApp,
    };
  },

  async revokeInvitation(actor: Actor, invitationId: string) {
    const invitation = await prisma.staffInvitation.findUnique({ where: { id: invitationId }, include: { salon: { select: { ownerId: true } } } });
    if (!invitation) throw { status: 404, code: "STAFF_INVITATION_NOT_FOUND", message: "Invitation not found." };
    await assertInvitationSalonAccess(actor, invitation.salonId);
    if (invitation.branchId) await assertInvitationSalonAccess(actor, invitation.branchId);
    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.staffInvitation.updateMany({
        where: {
          id: invitationId,
          status: { in: ["PENDING", "IN_PROGRESS"] },
          expiresAt: { gt: now },
          revokedAt: null,
        },
        data: { status: "REVOKED", revokedAt: now, tokenHash: tokenHash(randomToken()) },
      });
      if (changed.count !== 1) {
        const current = await tx.staffInvitation.findUnique({
          where: { id: invitationId },
          select: { status: true, expiresAt: true },
        });
        if (current?.expiresAt && current.expiresAt <= now && current.status !== "COMPLETED") {
          await tx.staffInvitation.updateMany({
            where: { id: invitationId, status: { in: ["PENDING", "IN_PROGRESS"] } },
            data: { status: "EXPIRED" },
          });
        }
        fail(409, "STAFF_INVITATION_NOT_ACTIVE", "Only active invitations can be revoked.");
      }
      await tx.subscriptionAuditLog.create({
        data: { actorId: actor.userId, vendorId: invitation.salon.ownerId, action: "STAFF_INVITATION_REVOKED", targetType: "STAFF_INVITATION", targetId: invitationId },
      });
      return tx.staffInvitation.findUniqueOrThrow({ where: { id: invitationId } });
    });
    return publicInvitation(updated);
  },

  async validateGuestInvitation(token: string) {
    const invitation = await resolvePublicInvitation(token, { allowSubmittedApplication: true });
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(invitation.salonId);
    return {
      valid: true,
      invitationId: invitation.id,
      expiresAt: invitation.expiresAt,
      applicationStatus: invitation.application?.status ?? null,
      applicationId: invitation.application?.id ?? null,
      staffId: invitation.application?.staffId ?? invitation.staffId ?? null,
      submittedAt: invitation.application?.submittedAt ?? null,
      reviewedAt: invitation.application?.reviewedAt ?? null,
      approvedAt: invitation.application?.approvedAt ?? null,
      rejectedAt: invitation.application?.rejectedAt ?? null,
      rejectionReason: invitation.application?.rejectionReason ?? null,
      changesRequestedReason: invitation.application?.changesRequestedReason ?? null,
      draft: exposeApplicationData(invitation.draft?.data),
      completed: invitation.draft?.completed ?? [],
      salon: {
        id: invitation.salon.id,
        name: invitation.salon.name,
        logo: invitation.salon.images[0]?.url ?? null,
        address: invitation.salon.address,
      },
      branch: invitation.branch,
      invitedStaff: {
        name: invitation.staffName,
        email: invitation.staffEmail,
        phone: invitation.staffPhone,
        designation: invitation.designation,
      },
      sections: [
        "Personal", "Employment", "Professional", "Bank", "Salary & Commission", "Schedule", "Documents", "Access",
      ],
      branchSelectionEnabled: branchModuleEnabled,
    };
  },

  async getGuestConfig(token: string) {
    const invitation = await resolvePublicInvitation(token);
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(invitation.salonId);
    const [services, categories] = await Promise.all([
      prisma.service.findMany({
        where: { salonId: { in: invitation.branchId ? [invitation.branchId] : [invitation.salonId] }, isActive: true },
        select: { id: true, name: true, baseDuration: true, basePrice: true },
        orderBy: { name: "asc" },
      }),
      prisma.serviceCategory.findMany({ where: { isActive: true, services: { some: { salonId: { in: invitation.branchId ? [invitation.branchId] : [invitation.salonId] } } } }, select: { id: true, name: true } }),
    ]);
    return {
      sections: [
        { key: "personal", title: "Personal", required: ["firstName", "phone"] },
        { key: "employment", title: "Employment", required: ["joiningDate"] },
        { key: "professional", title: "Professional", required: [] },
        { key: "bank", title: "Bank", required: [] },
        { key: "salaryCommission", title: "Salary & Commission", required: [] },
        { key: "schedule", title: "Schedule", required: [] },
        { key: "documents", title: "Documents", required: [] },
        { key: "access", title: "Access", required: [] },
      ],
      options: {
        employmentTypes: ["FULL_TIME", "PART_TIME", "CONTRACT", "FREELANCER"],
        employmentStatuses: ["ACTIVE", "INACTIVE", "ON_LEAVE", "SUSPENDED"],
        salaryTypes: ["FIXED", "HOURLY", "DAILY", "COMMISSION_BASED"],
        paymentFrequencies: ["MONTHLY", "WEEKLY", "DAILY"],
        paymentMethods: ["BANK_TRANSFER", "CASH", "UPI", "CHEQUE", "OTHER"],
        commissionTypes: ["PERCENTAGE", "FIXED_PER_SERVICE", "SERVICE_WISE", "CATEGORY_WISE"],
        accountTypes: ["SAVINGS", "CURRENT", "SALARY", "OTHER"],
        documentTypes: ["AADHAAR", "PAN", "ADDRESS_PROOF", "PROFESSIONAL_CERTIFICATE", "EXPERIENCE_LETTER", "BANK_PROOF", "EMPLOYMENT_AGREEMENT", "OTHER"],
        services,
        categories,
        branchSelectionEnabled: branchModuleEnabled,
      },
      prefills: {
        staffName: invitation.staffName,
        email: invitation.staffEmail,
        phone: invitation.staffPhone,
        designation: invitation.designation,
      },
    };
  },

  async saveDraft(token: string, payload: any) {
    const invitation = await resolvePublicInvitation(token);
    const merged = await prisma.$transaction(async (tx) => {
      const existing = await tx.staffInvitationDraft.findUnique({ where: { invitationId: invitation.id } });
      const currentData = existing ? exposeApplicationData(existing.data) : {};
      const data = protectApplicationData({ ...currentData, ...payload });
      const savedDraft = await tx.staffInvitationDraft.upsert({
        where: { invitationId: invitation.id },
        create: { invitationId: invitation.id, data, completed: payload.completed ?? [] },
        update: { data, completed: payload.completed ?? existing?.completed ?? [] },
      });
      await tx.staffInvitation.updateMany({
        where: { id: invitation.id, status: "PENDING" },
        data: { status: "IN_PROGRESS" },
      });
      const application = await tx.staffApplication.findUnique({ where: { invitationId: invitation.id } });
      if (!application) {
        const created = await tx.staffApplication.create({
          data: {
            invitationId: invitation.id,
            salonId: invitation.salonId,
            branchId: invitation.branchId,
            data,
            history: { create: { status: "DRAFT", data } },
          },
        });
        return { ...savedDraft, applicationStatus: created.status };
      }
      if (!["DRAFT", "CHANGES_REQUESTED"].includes(application.status)) {
        fail(409, "STAFF_APPLICATION_NOT_EDITABLE", "This staff application can no longer be edited.");
      }
      await tx.staffApplication.update({
        where: { id: application.id },
        data: { data },
      });
      return { ...savedDraft, applicationStatus: application.status };
    });
    return {
      invitationId: invitation.id,
      status: "IN_PROGRESS",
      applicationStatus: merged.applicationStatus,
      completed: merged.completed,
      savedAt: merged.updatedAt,
    };
  },

  async uploadGuestDocument(token: string, metadata: any, file: { buffer: Buffer; originalname: string; mimetype: string; size: number }) {
    const invitation = await resolvePublicInvitation(token);
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.mimetype) || file.size <= 0 || file.size > 10 * 1024 * 1024) {
      fail(400, "INVALID_STAFF_DOCUMENT", "Upload a PDF, JPEG, or PNG file up to 10 MB.");
    }
    const extension = file.mimetype === "application/pdf" ? ".pdf" : file.mimetype === "image/jpeg" ? ".jpg" : ".png";
    const storageKey = `${crypto.randomUUID()}${extension}`;
    const directory = privateDocumentDirectory();
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, storageKey), file.buffer, { flag: "wx" });
    try {
      const document = await prisma.staffInvitationDocument.create({
        data: {
          invitationId: invitation.id,
          documentType: metadata.documentType,
          encryptedDocumentNumber: metadata.documentNumber ? encrypt(metadata.documentNumber) : null,
          storageKey,
          originalFileName: path.basename(file.originalname).replace(/[^\w.-]/g, "_").slice(0, 120),
          mimeType: file.mimetype,
          expiryDate: metadata.expiryDate ? new Date(`${metadata.expiryDate}T00:00:00.000Z`) : null,
        },
      });
      return { id: document.id, documentType: document.documentType, uploadedAt: document.uploadedAt };
    } catch (error) {
      await fs.rm(path.join(directory, storageKey), { force: true });
      throw error;
    }
  },

  async submitGuestOnboarding(token: string) {
    const invitation = await resolvePublicInvitation(token);
    const draft = invitation.draft;
    if (!draft) throw { status: 400, code: "STAFF_ONBOARDING_DRAFT_REQUIRED", message: "Save onboarding information before submission." };
    let payload;
    try {
      payload = staffOnboardingSubmitSchema.parse(exposeApplicationData(draft.data));
    } catch (error) {
      if (error instanceof ZodError) fail(400, "STAFF_ONBOARDING_INVALID", "Complete the required onboarding fields before submitting.");
      throw error;
    }

    if (invitation.staffEmail
      && (!payload.personal.email || payload.personal.email.toLowerCase() !== invitation.staffEmail.toLowerCase())) {
      fail(400, "STAFF_INVITATION_EMAIL_MISMATCH", "The submitted email does not match the invitation.");
    }
    if (invitation.staffPhone && normalizePhone(payload.personal.phone) !== normalizePhone(invitation.staffPhone)) {
      fail(400, "STAFF_INVITATION_PHONE_MISMATCH", "The submitted phone does not match the invitation.");
    }
    let result;
    try {
      result = await prisma.$transaction(async (tx) => {
        const now = new Date();
        const application = await tx.staffApplication.findUnique({ where: { invitationId: invitation.id } });
        const resubmission = application?.status === "CHANGES_REQUESTED";
        const claim = await tx.staffInvitation.updateMany({
          where: {
            id: invitation.id,
            status: resubmission ? { in: ["PENDING", "IN_PROGRESS", "EXPIRED"] } : { in: ["PENDING", "IN_PROGRESS"] },
            ...(!resubmission ? { expiresAt: { gt: now } } : {}),
            revokedAt: null,
          },
          data: { status: "COMPLETED" },
        });
        if (claim.count !== 1) {
          const current = await tx.staffInvitation.findUnique({
            where: { id: invitation.id },
            select: { status: true, expiresAt: true, revokedAt: true },
          });
          if (!current) return fail(404, "STAFF_INVITATION_NOT_FOUND", "Invitation not found.");
          if (current.status === "COMPLETED") fail(409, "STAFF_INVITATION_COMPLETED", "This invitation has already been submitted.");
          if (current.status === "REVOKED" || current.revokedAt) fail(410, "STAFF_INVITATION_REVOKED", "This invitation has been revoked.");
          if (!resubmission && (current.status === "EXPIRED" || current.expiresAt <= now)) fail(410, "STAFF_INVITATION_EXPIRED", "This invitation has expired.");
          fail(409, "STAFF_INVITATION_UNAVAILABLE", "This invitation cannot be submitted.");
        }

        if (application && !["DRAFT", "CHANGES_REQUESTED", "SUBMITTED"].includes(application.status)) {
          fail(409, "STAFF_APPLICATION_NOT_EDITABLE", "This staff application can no longer be submitted.");
        }
        const previousStatus = application?.status ?? "DRAFT";
        const protectedData = protectApplicationData(payload);
        const savedApplication = application
          ? await tx.staffApplication.update({
              where: { id: application.id },
              data: {
                status: "PENDING_APPROVAL",
                data: protectedData,
                submittedAt: now,
                reviewedById: null,
                reviewedAt: null,
                rejectionReason: null,
                changesRequestedReason: null,
              },
            })
          : await tx.staffApplication.create({
              data: {
                invitationId: invitation.id,
                salonId: invitation.salonId,
                branchId: invitation.branchId,
                status: "PENDING_APPROVAL",
                data: protectedData,
                submittedAt: now,
              },
            });
        await tx.staffApplicationHistory.create({
          data: {
            applicationId: savedApplication.id,
            previousStatus,
            status: "PENDING_APPROVAL",
            data: protectedData,
          },
        });
        await tx.staffInvitation.update({
          where: { id: invitation.id },
          data: { status: "COMPLETED", submittedAt: now, staffId: null },
        });
        await tx.staffInvitationDraft.updateMany({
          where: { invitationId: invitation.id },
          data: {
            data: protectedData,
            completed: ["personal", "employment", "professional", "bank", "salaryCommission", "schedule", "documents", "access"],
          },
        });
        return { application: savedApplication, ownerId: invitation.salon.ownerId };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if ((error as { code?: string })?.code === "P2034") {
        fail(409, "STAFF_INVITATION_COMPLETED", "This invitation has already been submitted.");
      }
      throw error;
    }
    try {
      await notificationService.notify([result.ownerId], {
        type: "STAFF_APPLICATION_SUBMITTED",
        title: "New staff application",
        titleKey: "notification.staff_application_submitted_title",
        body: `${payload.personal.firstName} ${payload.personal.lastName ?? ""}`.trim() + " submitted a staff application for review.",
        bodyKey: "notification.staff_application_submitted_body",
        variables: { staff: `${payload.personal.firstName} ${payload.personal.lastName ?? ""}`.trim() },
        salonId: invitation.salonId,
        data: { applicationId: result.application.id, invitationId: invitation.id },
      });
    } catch (error) {
      logger.warn("staff_application_owner_notification_failed", {
        applicationId: result.application.id,
        message: error instanceof Error ? error.message : String(error),
      });
    }

    return {
      applicationId: result.application.id,
      submittedAt: result.application.submittedAt,
      name: `${payload.personal.firstName} ${payload.personal.lastName ?? ""}`.trim(),
      status: result.application.status,
    };
  },

  async listApplications(actor: Actor, query: any) {
    const isAdmin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
    const salons = await prisma.salon.findMany({
      where: isAdmin
        ? { parentId: null, ...(query.salonId ? { id: query.salonId } : {}) }
        : { parentId: null, ownerId: actor.userId },
      select: { id: true },
    });
    const salonIds = salons.map(({ id }) => id);
    if (!isAdmin && query.salonId && !salonIds.includes(query.salonId)) {
      fail(403, "STAFF_APPLICATION_ACCESS_DENIED", "You do not have access to applications for this salon.");
    }
    if (query.branchId) {
      const branch = await prisma.salon.findUnique({
        where: { id: query.branchId },
        select: { id: true, parentId: true },
      });
      if (!branch || !salonIds.includes(branch.parentId ?? branch.id)) {
        fail(403, "STAFF_APPLICATION_ACCESS_DENIED", "You do not have access to applications for this branch.");
      }
    }
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const dateFilter = query.dateFrom || query.dateTo ? {
      submittedAt: {
        ...(query.dateFrom ? { gte: new Date(`${query.dateFrom}T00:00:00.000Z`) } : {}),
        ...(query.dateTo ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) } : {}),
      },
    } : {};
    const summaryWhere: Prisma.StaffApplicationWhereInput = {
      salonId: query.salonId ?? { in: salonIds },
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...dateFilter,
    };
    const where: Prisma.StaffApplicationWhereInput = {
      ...summaryWhere,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { invitation: { OR: [
        { staffName: { contains: query.search, mode: "insensitive" } },
        { staffEmail: { contains: query.search, mode: "insensitive" } },
        { staffPhone: { contains: query.search, mode: "insensitive" } },
      ] } } : {}),
    };
    const [items, total, statusCounts] = await Promise.all([
      prisma.staffApplication.findMany({
        where,
        include: {
          salon: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true } },
          invitation: {
            select: {
              id: true,
              staffName: true,
              staffEmail: true,
              staffPhone: true,
              designation: true,
              documents: { select: { id: true, documentType: true, originalFileName: true, mimeType: true, verificationStatus: true, uploadedAt: true } },
            },
          },
        },
        orderBy: { submittedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.staffApplication.count({ where }),
      prisma.staffApplication.groupBy({
        by: ["status"],
        where: summaryWhere,
        _count: { _all: true },
      }),
    ]);
    const counts = new Map(statusCounts.map(({ status, _count }) => [status, _count._all]));
    return {
      items: items.map((item) => ({ ...item, data: exposeApplicationData(item.data) })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      summary: {
        total: statusCounts.reduce((sum, item) => sum + item._count._all, 0),
        pendingApproval: (counts.get("SUBMITTED") ?? 0) + (counts.get("PENDING_APPROVAL") ?? 0),
        approved: counts.get("APPROVED") ?? 0,
        rejected: counts.get("REJECTED") ?? 0,
        changesRequested: counts.get("CHANGES_REQUESTED") ?? 0,
      },
    };
  },

  async getApplication(actor: Actor, applicationId: string) {
    const application = await prisma.staffApplication.findUnique({
      where: { id: applicationId },
      include: {
        salon: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true } },
        invitation: {
          include: {
            documents: { select: { id: true, documentType: true, originalFileName: true, mimeType: true, verificationStatus: true, expiryDate: true, uploadedAt: true } },
          },
        },
        history: { orderBy: { createdAt: "asc" }, include: { actor: { select: { id: true, firstName: true, lastName: true } } } },
        reviewedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (!application) return fail(404, "STAFF_APPLICATION_NOT_FOUND", "Staff application not found.");
    await assertStaffApplicationAccess(actor, application.salonId);
    return {
      ...application,
      data: exposeApplicationData(application.data),
      history: application.history.map((item) => ({
        ...item,
        data: item.data ? exposeApplicationData(item.data) : null,
      })),
    };
  },

  async getApplicationDocument(actor: Actor, applicationId: string, documentId: string) {
    const application = await prisma.staffApplication.findUnique({ where: { id: applicationId }, select: { salonId: true, invitationId: true } });
    if (!application) return fail(404, "STAFF_APPLICATION_NOT_FOUND", "Staff application not found.");
    await assertStaffApplicationAccess(actor, application.salonId);
    const document = await prisma.staffInvitationDocument.findFirst({
      where: { id: documentId, invitationId: application.invitationId },
      select: { storageKey: true, originalFileName: true, mimeType: true },
    });
    if (!document) return fail(404, "STAFF_APPLICATION_DOCUMENT_NOT_FOUND", "Application document not found.");
    const directory = privateDocumentDirectory();
    const filePath = path.resolve(directory, path.basename(document.storageKey));
    if (path.dirname(filePath) !== directory) fail(404, "STAFF_APPLICATION_DOCUMENT_NOT_FOUND", "Application document not found.");
    return { filePath, fileName: document.originalFileName, mimeType: document.mimeType };
  },

  async reviewApplication(actor: Actor, applicationId: string, action: "APPROVE" | "REJECT" | "REQUEST_CHANGES", input: { reason?: string; staffRoleId?: string }) {
    const existing = await prisma.staffApplication.findUnique({
      where: { id: applicationId },
      include: { invitation: true, salon: { select: { id: true, name: true, ownerId: true } } },
    });
    if (!existing) return fail(404, "STAFF_APPLICATION_NOT_FOUND", "Staff application not found.");
    await assertStaffApplicationAccess(actor, existing.salonId);
    const assignedSalonId = action === "APPROVE" && await isBranchModuleEnabledForSalon(existing.salonId)
      ? existing.branchId ?? existing.salonId
      : existing.salonId;
    let approvedStaff: any;
    let updated;
    try {
      updated = await prisma.$transaction(async (tx) => {
        const current = await tx.staffApplication.findUnique({
          where: { id: applicationId },
          include: { invitation: true, salon: { select: { id: true, name: true, ownerId: true } } },
        });
        if (!current) return fail(404, "STAFF_APPLICATION_NOT_FOUND", "Staff application not found.");
        if (current.status !== "PENDING_APPROVAL") {
          fail(409, "STAFF_APPLICATION_NOT_PENDING", "Only applications pending approval can be reviewed.");
        }
        const now = new Date();
        const status = action === "APPROVE" ? "APPROVED" : action === "REJECT" ? "REJECTED" : "CHANGES_REQUESTED";
        const claim = await tx.staffApplication.updateMany({
          where: { id: applicationId, status: "PENDING_APPROVAL" },
          data: {
            status,
            reviewedById: actor.userId,
            reviewedAt: now,
            ...(action === "APPROVE" ? { approvedAt: now, rejectionReason: null, changesRequestedReason: null } : {}),
            ...(action === "REJECT" ? { rejectedAt: now, rejectionReason: input.reason, changesRequestedReason: null } : {}),
            ...(action === "REQUEST_CHANGES" ? { changesRequestedReason: input.reason, rejectionReason: null } : {}),
          },
        });
        if (claim.count !== 1) fail(409, "STAFF_APPLICATION_NOT_PENDING", "This application has already been reviewed.");

        if (action === "APPROVE") {
          let payload;
          try {
            payload = staffOnboardingSubmitSchema.parse(exposeApplicationData(current.data));
          } catch (error) {
            if (error instanceof ZodError) {
              fail(400, "STAFF_ONBOARDING_INVALID", "Complete the required onboarding fields before approving this application.");
            }
            throw error;
          }
          if (input.staffRoleId) {
            const role = await tx.staffRole.findFirst({
              where: {
                id: input.staffRoleId,
                OR: [
                  { salonId: { in: [current.salonId, ...(current.branchId ? [current.branchId] : [])] } },
                  { salonId: null },
                ],
              },
              select: { id: true },
            });
            if (!role) fail(400, "INVALID_STAFF_ROLE", "The selected staff role is not available for this salon.");
          }
          const email = payload.personal.email?.trim().toLowerCase();
          const phone = normalizePhone(payload.personal.phone);
          const existingEmail = email ? await tx.user.findFirst({
            where: { email: { equals: email, mode: "insensitive" } },
            select: { id: true, email: true, phone: true, countryCode: true },
          }) : null;
          const existingPhone = await tx.user.findFirst({
            where: { phone, countryCode: "+91" },
            select: { id: true, email: true, phone: true, countryCode: true },
          });
          if (existingEmail && existingPhone && existingEmail.id !== existingPhone.id) {
            fail(409, "STAFF_CONTACTS_BELONG_TO_DIFFERENT_ACCOUNTS", "The submitted email and phone belong to different accounts.");
          }
          const existingUser = existingEmail ?? existingPhone;
          if (existingUser && ((email && existingUser.email.toLowerCase() !== email)
            || existingUser.phone !== phone
            || existingUser.countryCode !== "+91")) {
            fail(409, "STAFF_CONTACTS_BELONG_TO_DIFFERENT_ACCOUNTS", "The submitted email and phone do not match the same account.");
          }
          const existingUserId = existingUser?.id;
          const profilePayload = {
            salonId: current.salonId,
            branchId: current.branchId,
            role: payload.employment.designation ?? payload.employment.jobRole ?? null,
            staffRoleId: input.staffRoleId,
            isActive: true,
            user: {
              ...(existingUserId ? { id: existingUserId } : {}),
              firstName: payload.personal.firstName,
              lastName: payload.personal.lastName,
              email: email ?? `${phone}@staff.zippsalon.local`,
              phone,
              countryCode: "+91",
              ...(!existingUserId ? { password: crypto.randomBytes(24).toString("hex") } : {}),
              gender: payload.personal.gender,
              dob: payload.personal.dateOfBirth,
            },
            profile: {
              personal: {
                profilePhotoUrl: payload.personal.profilePhotoUrl,
                whatsappNumber: payload.personal.whatsappNumber,
                alternateMobileNumber: payload.personal.alternateMobileNumber,
                address: payload.personal.address,
                country: payload.personal.country,
                state: payload.personal.state,
                city: payload.personal.city,
                pincode: payload.personal.pincode,
                emergencyContactName: payload.personal.emergencyContactName,
                emergencyContactNumber: payload.personal.emergencyContactNumber,
              },
              employment: { ...payload.employment, employmentStatus: "ACTIVE" },
              professional: payload.professional,
              bankDetails: payload.bankDetails,
              salary: payload.salary,
              commission: payload.commission,
              schedule: payload.schedule,
            },
          };
          const existingMembership = existingUserId
            ? await tx.salonStaff.findUnique({
                where: { userId_salonId: { userId: existingUserId, salonId: assignedSalonId } },
                select: { id: true, staffProfileId: true },
              })
            : null;
          if (existingMembership) {
            if (!existingMembership.staffProfileId) {
              fail(409, "STAFF_PROFILE_MISSING", "The existing staff member has no profile to attach this application to.");
            }
            approvedStaff = await tx.salonStaff.update({
              where: { id: existingMembership.id },
              data: {
                isActive: true,
                role: profilePayload.role,
                ...(input.staffRoleId ? { staffRoleId: input.staffRoleId } : {}),
                updatedById: actor.userId,
              },
              include: {
                user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, isActive: true } },
                salon: { include: { parent: { select: { id: true, name: true } } } },
                staffProfile: {
                  include: {
                    serviceAssignments: { include: { service: { select: { id: true, name: true, categoryId: true } } } },
                    workingSchedule: true,
                  },
                },
              },
            });
          } else {
            approvedStaff = await addStaffService(actor.userId, profilePayload, actor.roles, tx);
          }
          const profileId = approvedStaff.staffProfileId ?? approvedStaff.staffProfile?.id;
          if (!profileId) fail(500, "STAFF_PROFILE_CREATION_FAILED", "The staff profile could not be linked.");
          const documents = await tx.staffInvitationDocument.findMany({ where: { invitationId: current.invitationId } });
          for (const document of documents) {
            await tx.staffDocument.create({
              data: {
                staffProfileId: profileId,
                documentType: document.documentType,
                encryptedDocumentNumber: document.encryptedDocumentNumber,
                storageKey: document.storageKey,
                originalFileName: document.originalFileName,
                mimeType: document.mimeType,
                verificationStatus: document.verificationStatus,
                expiryDate: document.expiryDate,
              },
            });
          }
          await tx.staffInvitation.update({
            where: { id: current.invitationId },
            data: { status: "COMPLETED", staffId: approvedStaff.id },
          });
          await tx.staffApplication.update({
            where: { id: applicationId },
            data: { staffId: approvedStaff.id },
          });
        } else if (action === "REQUEST_CHANGES") {
          await tx.staffInvitation.update({
            where: { id: current.invitationId },
            data: { status: "IN_PROGRESS", staffId: null },
          });
        }
        await tx.staffApplicationHistory.create({
          data: {
            applicationId,
            actorId: actor.userId,
            previousStatus: current.status,
            status,
            reason: input.reason ?? null,
            data: current.data as Prisma.InputJsonValue,
          },
        });
        return {
          id: applicationId,
          status,
          reviewedAt: now,
          staffId: approvedStaff?.id ?? null,
          invitation: current.invitation,
          salon: current.salon,
        };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if ((error as { code?: string })?.code === "P2034") {
        fail(409, "STAFF_APPLICATION_NOT_PENDING", "This application has already been reviewed.");
      }
      if ((error as { code?: string })?.code === "P2002") {
        fail(409, "STAFF_ACCOUNT_ALREADY_EXISTS", "A staff account or membership already exists for this application.");
      }
      throw error;
    }

    if (approvedStaff) publishStaffCreatedEvents(approvedStaff);
    const reason = input.reason;
    const title = action === "APPROVE" ? "Staff application approved"
      : action === "REJECT" ? "Staff application rejected"
      : "Staff application needs changes";
    const message = action === "APPROVE"
      ? "Your application was approved. You can now sign in to ZippSalon."
      : action === "REJECT"
        ? `Your application was rejected. Reason: ${reason}`
        : `Please update your application. Requested changes: ${reason}`;
    const notificationTitleKey = action === "APPROVE"
      ? "notification.staff_application_approved_title"
      : action === "REJECT"
        ? "notification.staff_application_rejected_title"
        : "notification.staff_application_changes_title";
    const notificationBodyKey = action === "APPROVE"
      ? "notification.staff_application_approved_body"
      : action === "REJECT"
        ? "notification.staff_application_rejected_body"
        : "notification.staff_application_changes_body";
    if (approvedStaff?.user?.id) {
      try {
        await notificationService.notify([approvedStaff.user.id], {
          type: `STAFF_APPLICATION_${action}`,
          title,
          titleKey: notificationTitleKey,
          body: message,
          bodyKey: notificationBodyKey,
          variables: { reason: reason ?? "" },
          salonId: existing.salonId,
          data: { applicationId, staffId: approvedStaff.id, status: updated.status },
        });
      } catch (error) {
        logger.warn("staff_application_applicant_notification_failed", {
          applicationId,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    const applicantEmail = existing.invitation.staffEmail
      ?? exposeApplicationData(existing.data)?.personal?.email;
    if (applicantEmail) {
      try {
        await sendMail(
          { to: applicantEmail, subject: title, text: message },
          { vendorId: existing.salon.ownerId, salonId: existing.salonId },
        );
      } catch (error) {
        logger.warn("staff_application_email_notification_failed", {
          applicationId,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return updated;
  },
};
