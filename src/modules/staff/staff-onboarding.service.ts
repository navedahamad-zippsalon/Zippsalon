import crypto from "crypto";
import bcrypt from "bcrypt";
import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { staffOnboardingSubmitSchema } from "../../validators/staff-onboarding";
import { addStaffService } from "./staff.service";
import { isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import { encrypt, decrypt } from "../whatsapp/utils/encryption";

type Actor = { userId: string; roles: string[] };

const fail = (status: number, code: string, message: string): never => {
  throw { status, code, message };
};

const tokenHash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
const randomToken = () => crypto.randomBytes(32).toString("hex");
const normalizePhone = (phone: string) => phone.replace(/[\s()-]/g, "");

const privateDocumentDirectory = () =>
  path.resolve(process.env.STAFF_DOCUMENT_STORAGE_DIR || path.join(process.cwd(), "private", "staff-documents"));

async function assertInvitationSalonAccess(actor: Actor, salonId: string) {
  const admin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
  const salon = await prisma.salon.findUnique({ where: { id: salonId }, select: { id: true, parentId: true, ownerId: true, isActive: true } });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  if (!admin) {
    if (!actor.roles.includes("VENDOR") || salon.ownerId !== actor.userId) {
      fail(403, "STAFF_INVITATION_ACCESS_DENIED", "You do not have access to this salon.");
    }
  }
  return salon;
}

async function resolvePublicInvitation(token: string) {
  const now = new Date();
  const hash = tokenHash(token);
  const invitation = await prisma.staffInvitation.findUnique({
    where: { tokenHash: hash },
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
    const requiredSalonId = await prisma.salon.findFirst({
      where: {
        ownerId: actor.userId,
        parentId: null,
        isActive: true,
      },
      select: { id: true, name: true, ownerId: true },
      orderBy: { createdAt: "asc" },
    });
    const admin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
    if (!admin && !requiredSalonId) fail(404, "SALON_NOT_FOUND", "No owned salon was found.");
    if (!admin) await assertInvitationSalonAccess(actor, requiredSalonId!.id);
    if (admin && payload.salonId) fail(400, "SALON_ID_NOT_ACCEPTED", "Salon selection is not accepted in the guest invitation request.");

    let salon = requiredSalonId;
    if (admin) {
      salon = await prisma.salon.findFirst({
        where: { parentId: null, isActive: true, ...(payload.salonId ? { id: payload.salonId } : {}) },
        select: { id: true, name: true, ownerId: true },
        orderBy: { createdAt: "asc" },
      });
    }
    if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };

    if (payload.branchId) {
      const branch = await prisma.salon.findUnique({ where: { id: payload.branchId }, select: { id: true, parentId: true, isActive: true } });
      if (!branch || branch.parentId !== salon.id || !branch.isActive) fail(400, "INVALID_STAFF_INVITATION_BRANCH", "The branch does not belong to this salon.");
    }

    const token = randomToken();
    const expiresAt = new Date(Date.now() + (payload.expiresInHours ?? 72) * 60 * 60 * 1000);
    const invitation = await prisma.staffInvitation.create({
      data: {
        salonId: salon.id,
        branchId: payload.branchId ?? null,
        invitedById: actor.userId,
        staffName: payload.staffName?.trim() || null,
        staffEmail: payload.email?.trim().toLowerCase() || null,
        staffPhone: payload.phone ? normalizePhone(payload.phone) : null,
        designation: payload.designation?.trim() || null,
        tokenHash: tokenHash(token),
        expiresAt,
        status: "PENDING",
      },
    });
    await prisma.subscriptionAuditLog.create({
      data: {
        actorId: actor.userId,
        vendorId: salon.ownerId,
        action: "STAFF_INVITATION_GENERATED",
        targetType: "STAFF_INVITATION",
        targetId: invitation.id,
        details: { branchId: invitation.branchId, expiresAt },
      },
    });
    const invitationUrl = `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/staff/onboarding/${token}`;
    return { invitationId: invitation.id, invitationUrl, status: invitation.status, expiresAt };
  },

  async listInvitations(actor: Actor, query: any) {
    const admin = actor.roles.includes("ADMIN") || actor.roles.includes("SUPER_ADMIN");
    const ownedSalons = await prisma.salon.findMany({
      where: admin ? { parentId: null } : { parentId: null, ownerId: actor.userId },
      select: { id: true },
    });
    const salonIds = ownedSalons.map((item) => item.id);
    const now = new Date();
    await prisma.staffInvitation.updateMany({
      where: { salonId: { in: salonIds }, status: { in: ["PENDING", "IN_PROGRESS"] }, expiresAt: { lte: now } },
      data: { status: "EXPIRED" },
    });
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const where: any = {
      salonId: { in: salonIds },
      ...(query.status ? { status: query.status } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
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
    return { items: items.map((item) => ({ ...item, tokenHash: undefined })), pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
  },

  async getInvitation(actor: Actor, invitationId: string) {
    const invitation = await prisma.staffInvitation.findUnique({
      where: { id: invitationId },
      include: { salon: { select: { id: true, name: true, ownerId: true } }, branch: { select: { id: true, name: true } }, draft: true },
    });
    if (!invitation) throw { status: 404, code: "STAFF_INVITATION_NOT_FOUND", message: "Invitation not found." };
    await assertInvitationSalonAccess(actor, invitation.salonId);
    const result: any = { ...invitation, tokenHash: undefined };
    return result;
  },

  async resendInvitation(actor: Actor, invitationId: string) {
    const invitation = await prisma.staffInvitation.findUnique({ where: { id: invitationId }, include: { salon: { select: { id: true, name: true, ownerId: true } } } });
    if (!invitation) throw { status: 404, code: "STAFF_INVITATION_NOT_FOUND", message: "Invitation not found." };
    await assertInvitationSalonAccess(actor, invitation.salonId);
    if (invitation.status === "COMPLETED") fail(409, "STAFF_INVITATION_COMPLETED", "A completed invitation cannot be resent.");
    const token = randomToken();
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const updated = await prisma.staffInvitation.update({
      where: { id: invitationId },
      data: { tokenHash: tokenHash(token), status: "PENDING", expiresAt, revokedAt: null, submittedAt: null },
    });
    await prisma.subscriptionAuditLog.create({
      data: { actorId: actor.userId, vendorId: invitation.salon.ownerId, action: "STAFF_INVITATION_RESENT", targetType: "STAFF_INVITATION", targetId: invitationId, details: { expiresAt } },
    });
    return { invitationId: updated.id, invitationUrl: `${process.env.PUBLIC_APP_URL || "https://zippsalon.com"}/staff/onboarding/${token}`, status: updated.status, expiresAt };
  },

  async revokeInvitation(actor: Actor, invitationId: string) {
    const invitation = await prisma.staffInvitation.findUnique({ where: { id: invitationId }, include: { salon: { select: { ownerId: true } } } });
    if (!invitation) throw { status: 404, code: "STAFF_INVITATION_NOT_FOUND", message: "Invitation not found." };
    await assertInvitationSalonAccess(actor, invitation.salonId);
    const updated = await prisma.staffInvitation.update({
      where: { id: invitationId },
      data: { status: "REVOKED", revokedAt: new Date(), tokenHash: tokenHash(randomToken()) },
    });
    await prisma.subscriptionAuditLog.create({
      data: { actorId: actor.userId, vendorId: invitation.salon.ownerId, action: "STAFF_INVITATION_REVOKED", targetType: "STAFF_INVITATION", targetId: invitationId },
    });
    return updated;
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
    const payload = staffOnboardingSubmitSchema.parse(draft.data);

    if (invitation.staffEmail && payload.personal.email && payload.personal.email.toLowerCase() !== invitation.staffEmail.toLowerCase()) {
      fail(400, "STAFF_INVITATION_EMAIL_MISMATCH", "The submitted email does not match the invitation.");
    }
    if (invitation.staffPhone && normalizePhone(payload.personal.phone) !== normalizePhone(invitation.staffPhone)) {
      fail(400, "STAFF_INVITATION_PHONE_MISMATCH", "The submitted phone does not match the invitation.");
    }
    if (payload.personal.email) {
      const existingEmail = await prisma.user.findFirst({ where: { email: { equals: payload.personal.email, mode: "insensitive" } }, select: { id: true } });
      if (existingEmail) fail(409, "STAFF_DUPLICATE_EMAIL", "A staff user with this email already exists.");
    }
    const existingPhone = await prisma.user.findFirst({ where: { phone: payload.personal.phone, countryCode: "+91" }, select: { id: true } });
    if (existingPhone) fail(409, "STAFF_DUPLICATE_PHONE", "A staff user with this phone already exists.");

    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.staffInvitation.findUnique({ where: { id: invitation.id }, select: { id: true, status: true, staffId: true } });
      if (current?.status === "COMPLETED" && current.staffId) {
        return tx.salonStaff.findUnique({
          where: { id: current.staffId },
          include: {
            user: { select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true } },
            salon: true,
            staffProfile: true,
          },
        });
      }
      if (current?.status === "COMPLETED") fail(409, "STAFF_INVITATION_COMPLETED", "This invitation has already been submitted.");

      const requestedLocationId = invitation.branchId ?? invitation.salonId;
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
          password: await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 12),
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

      const staff = await addStaffService(invitation.invitedById, profilePayload, ["VENDOR"]);
      return staff;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    await prisma.$transaction(async (tx) => {
      const staffId = (result as any).id;
      const profileId = (result as any).staffProfileId ?? (result as any).staffProfile?.id;
      if (!profileId) fail(500, "STAFF_PROFILE_CREATION_FAILED", "The staff profile could not be linked.");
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
        data: { status: "COMPLETED", submittedAt: new Date(), staffId },
      });
      await tx.staffInvitationDraft.updateMany({ where: { invitationId: invitation.id }, data: { completed: ["personal", "employment", "professional", "bank", "salaryCommission", "schedule", "documents", "access"] } });
    });

    return {
      staffId: (result as any).id,
      mainSalonId: (result as any).mainSalonId,
      branchId: (result as any).branchId,
      name: `${payload.personal.firstName} ${payload.personal.lastName ?? ""}`.trim(),
      status: "COMPLETED",
    };
  },
};
