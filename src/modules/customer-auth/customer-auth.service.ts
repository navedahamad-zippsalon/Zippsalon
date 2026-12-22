import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { Gender } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { getUserPermissions } from "../rbac/rbac.service";
import { normalizePhone as normalizeE164Phone } from "../whatsapp/utils/phone";
import { sendMail } from "../delivery/smtp.service";
import { sendOtp as sendWhatsAppOtp } from "../delivery/whatsapp-config.service";
import { ConfigurationScope } from "../delivery/smtp.service";
import { createTranslator, languageFromDatabase, SupportedLanguage } from "../i18n/i18n.translations";
import { getCustomerProfileStatus } from "../customer/customer-profile.service";
import { customerInvitationsService } from "../customer-invitations/customer-invitations.service";
import { applyReferralForRegistration, processReferralRewardsForCustomer } from "../customer/referral.service";

const JWT_SECRET = process.env.JWT_SECRET as string;
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const CUSTOMER_PERMISSIONS = [
  "customer.profile.view", "customer.profile.update", "customer.services.view", "customer.products.view",
  "customer.bookings.view", "customer.bookings.create", "customer.bookings.cancel", "customer.feed.view", "customer.stories.view",
] as const;

const hashOtp = (code: string) => crypto.createHmac("sha256", JWT_SECRET).update(code).digest("hex");
const randomOtp = () => String(crypto.randomInt(100000, 1000000));
const normalizeEmail = (email?: string) => email?.trim().toLowerCase() || undefined;
/**
 * Customer contact numbers are stored in E.164 form.  In particular, accept
 * the common Indian representations `9876543210`, `919876543210`, and
 * `+919876543210` as the same identifier.  The generic WhatsApp helper treats
 * a number without `+` as local, so passing `91...` to it directly would add
 * the country code a second time.
 */
const normalizePhone = (phone?: string) => {
  if (!phone) return undefined;
  const compact = phone.trim().replace(/[\s().-]/g, "");
  const digits = compact.replace(/^\+/, "").replace(/^00/, "");
  const canonical = compact.startsWith("+") || compact.startsWith("00")
    ? `+${digits}`
    : /^91\d{10}$/.test(digits) ? `+${digits}` : compact;
  return normalizeE164Phone(canonical);
};
const ipRequests = new Map<string, number[]>();
function enforceIpRateLimit(ip?: string) {
  if (!ip) return;
  const now = Date.now(); const recent = (ipRequests.get(ip) ?? []).filter((time) => time > now - 15 * 60 * 1000);
  if (recent.length >= 10) throw { status: 429, code: "OTP_RATE_LIMITED", message: "Too many OTP requests. Please try again later." };
  recent.push(now); ipRequests.set(ip, recent);
}

async function ensureCustomerRole() {
  const role = await prisma.role.upsert({ where: { name: "CUSTOMER" }, update: { isActive: true }, create: { name: "CUSTOMER" } });
  const permissions = await Promise.all(CUSTOMER_PERMISSIONS.map((action) => prisma.permission.upsert({ where: { action }, update: {}, create: { action, description: `Customer access: ${action}` } })));
  await prisma.rolePermission.createMany({ data: permissions.map((permission) => ({ roleId: role.id, permissionId: permission.id })), skipDuplicates: true });
  return role;
}

async function validateSalon(vendorId: string, branchId?: string) {
  const salon = branchId
    ? await prisma.salon.findFirst({ where: { id: branchId, parentId: { not: null }, isActive: true, parent: { ownerId: vendorId, isActive: true } } })
    : await prisma.salon.findFirst({ where: { ownerId: vendorId, parentId: null, isActive: true } });
  if (!salon) throw { status: 400, code: "INVALID_SALON_OR_BRANCH", message: "The selected salon or branch is invalid." };
  return salon;
}

async function issueChallenge(userId: string, channel: "EMAIL" | "WHATSAPP", email?: string, phone?: string, ip?: string, configurationScope: ConfigurationScope = {}, language: SupportedLanguage = "en") {
  enforceIpRateLimit(ip);
  const identifierWhere = email ? { email } : { phone };
  const cooldown = await prisma.customerOtpChallenge.findFirst({ where: { userId, channel, ...identifierWhere }, orderBy: { createdAt: "desc" } });
  if (cooldown && cooldown.createdAt > new Date(Date.now() - 30 * 1000)) throw { status: 429, code: "OTP_RATE_LIMITED", message: "Please wait before requesting another OTP." };
  const recent = await prisma.customerOtpChallenge.count({ where: { userId, channel, ...(email ? { email } : { phone }), createdAt: { gt: new Date(Date.now() - 15 * 60 * 1000) } } });
  if (recent >= 3) throw { status: 429, code: "OTP_RATE_LIMITED", message: "Too many OTP requests. Please try again later." };
  const code = randomOtp();
  await prisma.customerOtpChallenge.updateMany({ where: { userId, channel, ...(email ? { email } : { phone }), consumedAt: null }, data: { consumedAt: new Date() } });
  const challenge = await prisma.customerOtpChallenge.create({ data: { userId, channel, email, phone, codeHash: hashOtp(code), expiresAt: new Date(Date.now() + OTP_TTL_MS) } });
  try {
    if (channel === "WHATSAPP") {
      await sendWhatsAppOtp(phone!, code, configurationScope);
    } else {
      const t = createTranslator(language);
      const text = t("auth.otp_email_text", undefined, { code });
      await sendMail({
        to: email!,
        subject: t("auth.otp_email_subject"),
        text,
        html: `<p>${text.replace(code, `<strong>${code}</strong>`)}</p><p>${t("auth.otp_email_expiry")}</p>`,
      }, configurationScope);
    }
  } catch (error: any) {
    await prisma.customerOtpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
    throw error?.code ? error : { status: 503, code: "OTP_PROVIDER_UNAVAILABLE", message: "OTP delivery is temporarily unavailable." };
  }
  return { accepted: true, challengeId: challenge.id, expiresInSeconds: OTP_TTL_MS / 1000, ...(process.env.NODE_ENV === "test" && process.env.CUSTOMER_OTP_EXPOSE_TEST === "true" ? { testOtp: code } : {}) };
}

export async function register(input: {
  firstName: string;
  lastName?: string;
  email: string;
  phone: string;
  countryCode: string;
  gender?: Gender | null;
  vendorId?: string;
  branchId?: string;
  inviteCode?: string;
  inviteToken?: string;
  referralCode?: string;
}, language: SupportedLanguage = "en", ip?: string) {
  const email = normalizeEmail(input.email)!; const phone = normalizePhone(input.phone)!;
  const invitation = input.inviteCode
    ? await customerInvitationsService.validateInvitationForRegistration(input.inviteCode, input.inviteToken, {
      email,
      mobile: phone,
      countryCode: input.countryCode,
      vendorId: input.vendorId,
      branchId: input.branchId,
    })
    : null;
  if (!invitation && !input.vendorId && !input.referralCode) {
    throw { status: 400, code: "INVALID_SALON_OR_BRANCH", message: "Select a salon or provide a valid invitation or referral code." };
  }
  const salon = invitation
    ? { id: invitation.salonId, ownerId: invitation.ownerId }
    : input.vendorId ? await validateSalon(input.vendorId, input.branchId) : null;
  const existing = await prisma.user.findFirst({ where: { OR: [{ email }, { phone }] }, include: { roles: { include: { role: true } } } });
  if (existing) throw { status: 409, code: "CUSTOMER_ALREADY_EXISTS", message: "A customer account already exists for this email or phone." };
  const role = await ensureCustomerRole();
  const password = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({ data: { firstName: input.firstName, lastName: input.lastName, email, phone, countryCode: input.countryCode, gender: input.gender ?? null, password, passwordConfigured: false, source: "CUSTOMER", isActive: false } });
    await tx.userRole.create({ data: { userId: created.id, roleId: role.id } });
    if (input.referralCode) {
      await applyReferralForRegistration(tx, created.id, input.referralCode);
    }
    if (invitation) {
      await customerInvitationsService.linkRegistrationToInvitation(tx, invitation.id, created.id);
    } else if (salon) {
      await tx.salonCustomer.create({ data: { userId: created.id, salonId: salon.id } });
    }
    return created;
  });
  const configurationScope = invitation
    ? { vendorId: invitation.ownerId, salonId: invitation.salonId }
    : salon ? { vendorId: salon.ownerId, salonId: salon.id } : {};
  return {
    userId: user.id,
    ...(invitation ? { invitationId: invitation.id } : {}),
    ...(await issueChallenge(user.id, "EMAIL", email, undefined, ip, configurationScope, language)),
  };
}

export async function requestOtp(channel: "EMAIL" | "WHATSAPP", identifier: string, ip?: string, requestedLanguage: SupportedLanguage = "en", explicitLanguage?: SupportedLanguage) {
  const email = channel === "EMAIL" ? normalizeEmail(identifier) : undefined;
  const phone = channel === "WHATSAPP" ? normalizePhone(identifier) : undefined;
  const now = new Date();
  const invitationEligibility = {
    status: "PENDING" as const,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    salon: { isActive: true, OR: [{ parentId: null }, { parent: { isActive: true } }] },
  };
  const user = await prisma.user.findFirst({
    where: {
      AND: [
        email ? { email } : { phone },
        {
          OR: [
            { salonCustomers: { some: { salon: { isActive: true } } } },
            { customerInvitations: { some: invitationEligibility } },
          ],
        },
      ],
    },
    include: {
      roles: { include: { role: true } },
      salonCustomers: {
        where: { salon: { isActive: true } },
        select: { salonId: true, salon: { select: { ownerId: true } } },
        take: 1,
      },
      customerInvitations: {
        where: invitationEligibility,
        select: { salon: { select: { id: true, ownerId: true } } },
        take: 1,
      },
    },
  });
  if (!user || (!user.salonCustomers.length && !user.customerInvitations.length)) {
    throw { status: 404, code: "CUSTOMER_NOT_FOUND", message: "No customer account is registered for these contact details." };
  }
  const membership = user.salonCustomers[0];
  const invitation = user.customerInvitations[0];
  const language = explicitLanguage ?? languageFromDatabase(user.preferredLanguage) ?? requestedLanguage;
  const configurationScope = membership
    ? { vendorId: membership.salon.ownerId, salonId: membership.salonId }
    : invitation
      ? { vendorId: invitation.salon.ownerId, salonId: invitation.salon.id }
      : {};
  return issueChallenge(user.id, channel, email, phone, ip, configurationScope, language);
}

export async function verifyOtp(channel: "EMAIL" | "WHATSAPP", identifier: string, code: string, challengeId?: string) {
  const email = channel === "EMAIL" ? normalizeEmail(identifier) : undefined;
  const phone = channel === "WHATSAPP" ? normalizePhone(identifier) : undefined;
  const challenge = challengeId
    ? await prisma.customerOtpChallenge.findUnique({ where: { id: challengeId } })
    : await prisma.customerOtpChallenge.findFirst({ where: { channel, ...(email ? { email } : { phone }), consumedAt: null }, orderBy: { createdAt: "desc" } });
  const matchesIdentifier = challenge && challenge.channel === channel && (email ? challenge.email === email : challenge.phone === phone);
  if (!challenge || !matchesIdentifier || challenge.consumedAt) throw { status: 400, code: "INVALID_OTP", message: "Invalid verification code" };
  if (challenge.expiresAt <= new Date()) throw { status: 400, code: "OTP_EXPIRED", message: "Verification code has expired. Please request a new code." };
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) throw { status: 400, code: "OTP_MAX_ATTEMPTS", message: "Maximum OTP verification attempts exceeded." };
  if (challenge.codeHash !== hashOtp(code)) {
    const updated = await prisma.customerOtpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
    if (updated.attempts >= OTP_MAX_ATTEMPTS) throw { status: 400, code: "OTP_MAX_ATTEMPTS", message: "Maximum OTP verification attempts exceeded." };
    throw { status: 400, code: "INVALID_OTP", message: "Invalid verification code" };
  }
  // The challenge's userId was fixed when the OTP was requested.  Never run a
  // second email/phone lookup here: it could select a different account and
  // was the source of the false account-conflict error.
  const now = new Date();
  const user = challenge.userId
    ? await prisma.user.findUnique({
      where: { id: challenge.userId },
      include: {
        roles: { include: { role: true } },
        salonCustomers: { where: { salon: { isActive: true } }, select: { salonId: true } },
        customerInvitations: {
          where: {
            status: "PENDING",
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            salon: { isActive: true, OR: [{ parentId: null }, { parent: { isActive: true } }] },
          },
          select: { id: true },
        },
        referralRedemptionsReceived: {
          where: { status: { not: "CANCELLED" } },
          select: { id: true },
        },
      },
    })
    : null;
  if (!user || (!user.salonCustomers.length && !user.customerInvitations.length && !user.referralRedemptionsReceived.length)) {
    throw { status: 403, code: "CUSTOMER_SALON_ACCESS_DENIED", message: "This customer is not associated with an active salon." };
  }
  const customerRole = await ensureCustomerRole();
  if (!user.roles.some(({ role }) => role.name === "CUSTOMER")) {
    await prisma.userRole.createMany({ data: [{ userId: user.id, roleId: customerRole.id }], skipDuplicates: true });
  }
  // Claim the one-time challenge atomically so simultaneous verify requests
  // cannot both receive a session from the same code.
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.customerOtpChallenge.updateMany({ where: { id: challenge.id, consumedAt: null }, data: { consumedAt: new Date() } });
    if (claimed.count !== 1) throw { status: 400, code: "INVALID_OTP", message: "Invalid verification code" };
    await tx.user.update({ where: { id: user.id }, data: { isActive: true } });
    const activeMappings = await tx.salonCustomer.count({ where: { userId: user.id, salon: { isActive: true } } });
    const acceptedInvitations = await customerInvitationsService.acceptRegistrationInvitations(tx, user.id);
    await processReferralRewardsForCustomer(tx, user.id, "REGISTRATION_OTP");
    const referralAccess = await tx.customerReferralRedemption.count({
      where: { referredCustomerId: user.id, status: { not: "CANCELLED" } },
    });
    if (!activeMappings && !acceptedInvitations && !referralAccess) {
      throw { status: 403, code: "CUSTOMER_SALON_ACCESS_DENIED", message: "This customer is not associated with an active salon." };
    }
  });
  const permissions = await getUserPermissions(user.id);
  const trackingSessionId = crypto.randomUUID();
  const token = jwt.sign({ userId: user.id, roles: ["CUSTOMER"], trackingSessionId }, JWT_SECRET, { expiresIn: "7d" });
  const profileStatus = await getCustomerProfileStatus(user.id);
  const customer = { id: user.id, accountType: "CUSTOMER", firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone, countryCode: user.countryCode, ...profileStatus };
  return { accessToken: token, token, user: customer, customer, permissions, trackingSessionId };
}

export async function setupInitialPassword(userId: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordConfigured: true },
  });
  if (!user) throw { status: 404, code: "CUSTOMER_NOT_FOUND", message: "Customer not found." };
  if (user.passwordConfigured) {
    throw { status: 409, code: "PASSWORD_ALREADY_CONFIGURED", message: "A password is already configured for this account." };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const result = await prisma.user.updateMany({
    where: { id: userId, passwordConfigured: false },
    data: { password: passwordHash, passwordConfigured: true },
  });
  if (result.count !== 1) {
    throw { status: 409, code: "PASSWORD_ALREADY_CONFIGURED", message: "A password is already configured for this account." };
  }

  return getCustomerProfileStatus(userId);
}

export const customerPermissions = [...CUSTOMER_PERMISSIONS];
