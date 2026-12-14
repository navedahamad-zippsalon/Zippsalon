import crypto from "crypto";
import bcrypt from "bcrypt";
import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { prisma } from "../../infrastructure/database/prisma";
import { staffOnboardingSubmitSchema } from "../../validators/staff-onboarding";
import { addStaffService, publishStaffCreatedEvents } from "./staff.service";
import { isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import { encrypt, decrypt } from "../whatsapp/utils/encryption";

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
  return { ...safeInvitation, inviteCode: inviteCodeEncrypted ? decrypt(inviteCodeEncrypted) : null };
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

async function resolvePublicInvitation(token: string) {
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
    },
  });
  if (!invitation) throw { status: 404, code: "STAFF_INVITATION_NOT_FOUND", message: "The invitation link is invalid." };
  if (invitation.status === "REVOKED" || invitation.revokedAt) fail(410, "STAFF_INVITATION_REVOKED", "This invitation has been revoked.");
  if (invitation.status === "COMPLETED") fail(409, "STAFF_INVITATION_COMPLETED", "This invitation has already been submitted.");
  if (invitation.expiresAt <= now || invitation.status === "EXPIRED") {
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
        return { invitationId: invitation.id, invitationUrl: invitationUrl(token), inviteCode, status: invitation.status, expiresAt };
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
        include: { salon: { select: { id: true, name: true } }, branch: { select: { id: true, name: true } } },
      }),
      prisma.staffInvitation.count({ where }),
    ]);
    return { items: items.map(publicInvitation), pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
  },

  async getInvitation(actor: Actor, invitationId: string) {
    const invitation = await prisma.staffInvitation.findUnique({
      where: { id: invitationId },
      include: { salon: { select: { id: true, name: true, ownerId: true } }, branch: { select: { id: true, name: true } }, draft: true },
    });
    if (!invitation) throw { status: 404, code: "STAFF_INVITATION_NOT_FOUND", message: "Invitation not found." };
    await assertInvitationSalonAccess(actor, invitation.salonId);
    if (invitation.branchId) await assertInvitationSalonAccess(actor, invitation.branchId);
    return publicInvitation(invitation);
  },

  async resendInvitation(actor: Actor, invitationId: string) {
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
        return {
          invitationId: updated.id,
          invitationUrl: invitationUrl(token),
          inviteCode,
          status: updated.status,
          expiresAt,
        };
      } catch (error) {
        if (isInviteCodeConflict(error)) continue;
        throw error;
      }
    }
    fail(503, "INVITATION_CODE_UNAVAILABLE", "Unable to generate an invitation code. Please try again.");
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
    const invitation = await resolvePublicInvitation(token);
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(invitation.salonId);
    return {
      valid: true,
      invitationId: invitation.id,
      expiresAt: invitation.expiresAt,
      draft: invitation.draft?.data ?? {},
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
    if (invitation.status === "PENDING") {
      await prisma.staffInvitation.update({ where: { id: invitation.id }, data: { status: "IN_PROGRESS" } });
    }
    const merged = await prisma.$transaction(async (tx) => {
      const existing = await tx.staffInvitationDraft.findUnique({ where: { invitationId: invitation.id } });
      const data = existing ? { ...existing.data as object, ...payload } : payload;
      return tx.staffInvitationDraft.upsert({
        where: { invitationId: invitation.id },
        create: { invitationId: invitation.id, data, completed: payload.completed ?? [] },
        update: { data, completed: payload.completed ?? existing?.completed ?? [] },
      });
    });
    return { invitationId: invitation.id, status: "IN_PROGRESS", completed: merged.completed, savedAt: merged.updatedAt };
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
      payload = staffOnboardingSubmitSchema.parse(draft.data);
    } catch (error) {
      if (error instanceof ZodError) fail(400, "STAFF_ONBOARDING_INVALID", "Complete the required onboarding fields before submitting.");
      throw error;
    }

    if (invitation.staffEmail && payload.personal.email && payload.personal.email.toLowerCase() !== invitation.staffEmail.toLowerCase()) {
      fail(400, "STAFF_INVITATION_EMAIL_MISMATCH", "The submitted email does not match the invitation.");
    }
    if (invitation.staffPhone && normalizePhone(payload.personal.phone) !== normalizePhone(invitation.staffPhone)) {
      fail(400, "STAFF_INVITATION_PHONE_MISMATCH", "The submitted phone does not match the invitation.");
    }
    const generatedPassword = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 12);
    let result;
    try {
      result = await prisma.$transaction(async (tx) => {
        const now = new Date();
        const claim = await tx.staffInvitation.updateMany({
          where: {
            id: invitation.id,
            status: { in: ["PENDING", "IN_PROGRESS"] },
            expiresAt: { gt: now },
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
          if (current.status === "EXPIRED" || current.expiresAt <= now) fail(410, "STAFF_INVITATION_EXPIRED", "This invitation has expired.");
          fail(409, "STAFF_INVITATION_UNAVAILABLE", "This invitation cannot be submitted.");
        }

        if (payload.personal.email) {
          const existingEmail = await tx.user.findFirst({
            where: { email: { equals: payload.personal.email, mode: "insensitive" } },
            select: { id: true },
          });
          if (existingEmail) fail(409, "STAFF_DUPLICATE_EMAIL", "A staff user with this email already exists.");
        }
        const existingPhone = await tx.user.findFirst({
          where: { phone: normalizePhone(payload.personal.phone), countryCode: "+91" },
          select: { id: true },
        });
        if (existingPhone) fail(409, "STAFF_DUPLICATE_PHONE", "A staff user with this phone already exists.");

        const inviter = await tx.user.findUnique({
          where: { id: invitation.invitedById },
          select: { roles: { where: { role: { isActive: true } }, select: { role: { select: { name: true } } } } },
        });
        if (!inviter) return fail(404, "STAFF_INVITATION_INVITER_NOT_FOUND", "The invitation is no longer available.");
        const inviterRoles = inviter.roles.map(({ role }) => role.name);
        const profilePayload = {
          salonId: invitation.salonId,
          branchId: invitation.branchId,
          role: payload.employment.designation ?? payload.employment.jobRole ?? null,
          isActive: true,
          user: {
            firstName: payload.personal.firstName,
            lastName: payload.personal.lastName,
            email: payload.personal.email ?? `${normalizePhone(payload.personal.phone)}@staff.zippsalon.local`,
            phone: normalizePhone(payload.personal.phone),
            countryCode: "+91",
            password: generatedPassword,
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
            employment: payload.employment,
            professional: payload.professional,
            bankDetails: payload.bankDetails,
            salary: payload.salary,
            commission: payload.commission,
            schedule: payload.schedule,
          },
        };
        const staffMember = await addStaffService(invitation.invitedById, profilePayload, inviterRoles, tx);
        const staffId = staffMember.id;
        const profileId = staffMember.staffProfileId ?? staffMember.staffProfile?.id;
        if (!profileId) return fail(500, "STAFF_PROFILE_CREATION_FAILED", "The staff profile could not be linked.");
        const stagedDocuments = await tx.staffInvitationDocument.findMany({ where: { invitationId: invitation.id } });
        for (const document of stagedDocuments) {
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
          where: { id: invitation.id },
          data: { submittedAt: now, staffId },
        });
        await tx.staffInvitationDraft.updateMany({
          where: { invitationId: invitation.id },
          data: { completed: ["personal", "employment", "professional", "bank", "salaryCommission", "schedule", "documents", "access"] },
        });
        return staffMember;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if ((error as { code?: string })?.code === "P2034") {
        fail(409, "STAFF_INVITATION_COMPLETED", "This invitation has already been submitted.");
      }
      throw error;
    }
    publishStaffCreatedEvents(result);

    return {
      staffId: result.id,
      mainSalonId: result.mainSalonId,
      branchId: result.branchId,
      name: `${payload.personal.firstName} ${payload.personal.lastName ?? ""}`.trim(),
      status: "COMPLETED",
    };
  },
};
