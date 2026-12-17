import { prisma } from "../../infrastructure/database/prisma";
import { getBookingAppointmentTimeFields } from "../booking/booking-time";
import { bookingCustomerView } from "../booking/booking-customer";
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { AttendanceStatus, BookingStatus, Prisma, StaffDocumentType } from "@prisma/client";
import { startOfDay, endOfDay, subDays } from "date-fns";
import bcrypt from "bcrypt";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { APP_CONSTANTS } from "../../common/constants/app.constants";
import { encrypt, decrypt } from "../whatsapp/utils/encryption";
import QRCode from "qrcode";
import { StaffBankDetailsInput } from "../../validators/staff-bank-details";
import { isVendorUser } from "../../common/utils/role.util";
import { isBranchModuleEnabledForActor, isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import { ensureStaffProfile } from "./staff-profile.helper";
import { publishSlotAvailabilityUpdated, publishStaffStatusChanged } from "../../infrastructure/realtime/slot-socket";
import { customerDiscoveryConfig } from "../../config/customer-discovery";
import { getLocalDateTimeParts } from "../salon/branch-working-hours";
import { notificationService } from "../notification/notification.service";

const currentSalonDate = () => getLocalDateTimeParts(new Date(), customerDiscoveryConfig.timeZone).date;

const toDateOnly = (value?: string | Date | null) => {
    if (!value) return undefined;
    const date = value instanceof Date ? value : new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) throw { status: 400, code: "INVALID_DATE", message: "A valid date is required." };
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
};

const buildStaffProfileData = (input: any = {}) => {
    const personal = input.personal ?? {};
    const employment = input.employment ?? {};
    const professional = input.professional ?? {};
    const data: Record<string, unknown> = {
        profilePhotoUrl: personal.profilePhotoUrl,
        whatsappNumber: personal.whatsappNumber,
        alternateMobileNumber: personal.alternateMobileNumber,
        address: personal.address,
        country: personal.country,
        state: personal.state,
        city: personal.city,
        pincode: personal.pincode,
        emergencyContactName: personal.emergencyContactName,
        emergencyContactNumber: personal.emergencyContactNumber,
        emergencyRelationship: personal.emergencyRelationship,
        designation: employment.designation,
        jobRole: employment.jobRole,
        department: employment.department,
        employmentType: employment.employmentType,
        joiningDate: toDateOnly(employment.joiningDate),
        reportingManagerId: employment.reportingManagerId,
        employmentStatus: employment.employmentStatus,
        experienceYears: employment.experienceYears === undefined ? undefined : new Prisma.Decimal(employment.experienceYears),
        previousCompany: employment.previousCompany,
        previousDesignation: employment.previousDesignation,
        description: employment.description,
        specialization: professional.specialization,
        skills: professional.skills,
        serviceCategoryIds: professional.serviceCategoryIds,
        certifications: professional.certifications,
        professionalQualification: professional.professionalQualification,
        languagesKnown: professional.languagesKnown,
        bio: professional.bio,
        portfolioImages: professional.portfolioImages,
    };
    return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
};

async function validateStaffProfileRelations(tx: Prisma.TransactionClient, vendorId: string, staffProfileId: string, input: any) {
    const professional = input.professional ?? {};
    const serviceIds: string[] = [...new Set<string>(professional.serviceIds ?? [])];
    const categoryIds: string[] = [...new Set<string>(professional.serviceCategoryIds ?? [])];
    const rules = input.commission?.rules ?? [];
    const ruleServiceIds: string[] = [...new Set<string>(rules.map((rule: any) => rule.serviceId).filter(Boolean))];
    const ruleCategoryIds: string[] = [...new Set<string>(rules.map((rule: any) => rule.categoryId).filter(Boolean))];
    const salons = await tx.salon.findMany({ where: { ownerId: vendorId }, select: { id: true } });
    const salonIds = salons.map(({ id }) => id);
    if (serviceIds.length || ruleServiceIds.length) {
        const services = await tx.service.findMany({
            where: { id: { in: [...serviceIds, ...ruleServiceIds] }, salonId: { in: salonIds }, isActive: true },
            select: { id: true },
        });
        if (services.length !== new Set([...serviceIds, ...ruleServiceIds]).size) {
            throw { status: 400, code: "INVALID_STAFF_SERVICE", message: "One or more selected services do not belong to this vendor." };
        }
    }
    if (categoryIds.length || ruleCategoryIds.length) {
        const categories = await tx.serviceCategory.findMany({
            where: { id: { in: [...categoryIds, ...ruleCategoryIds] }, isActive: true },
            select: { id: true },
        });
        if (categories.length !== new Set([...categoryIds, ...ruleCategoryIds]).size) {
            throw { status: 400, code: "INVALID_STAFF_SERVICE_CATEGORY", message: "One or more selected service categories are invalid." };
        }
    }
    const reportingManagerId = input.employment?.reportingManagerId;
    if (reportingManagerId) {
        if (reportingManagerId === staffProfileId || !await tx.staffProfile.findFirst({
            where: { id: reportingManagerId, vendorId },
            select: { id: true },
        })) {
            throw { status: 400, code: "INVALID_REPORTING_MANAGER", message: "The reporting manager must be a different staff member belonging to this vendor." };
        }
    }
    for (const rule of rules) {
        if (rule.rateType === "PERCENTAGE" && rule.rate > 100) {
            throw { status: 400, code: "INVALID_COMMISSION_RATE", message: "Commission percentage must be between 0 and 100." };
        }
    }
    const ruleKeys = rules.map((rule: any) => rule.serviceId ? `service:${rule.serviceId}` : `category:${rule.categoryId}`);
    if (new Set(ruleKeys).size !== ruleKeys.length) {
        throw { status: 400, code: "DUPLICATE_COMMISSION_RULE", message: "A commission rule can be configured only once per service or category." };
    }
    return { serviceIds, categoryIds, rules };
}

async function persistStaffProfileRelations(
    tx: Prisma.TransactionClient,
    staffProfileId: string,
    vendorId: string,
    input: any,
) {
    const { serviceIds, rules } = await validateStaffProfileRelations(tx, vendorId, staffProfileId, input);
    const professional = input.professional ?? {};
    if (professional.serviceIds !== undefined) {
        await tx.staffService.deleteMany({ where: { staffProfileId } });
        if (serviceIds.length) {
            await tx.staffService.createMany({
                data: serviceIds.map((serviceId: string) => ({ staffProfileId, serviceId })),
            });
        }
    }

    if (input.salary) {
        const salary = input.salary;
        await tx.staffSalaryDetails.upsert({
            where: { staffProfileId },
            create: {
                staffProfileId,
                salaryType: salary.salaryType,
                basicSalary: salary.basicSalary == null ? null : new Prisma.Decimal(salary.basicSalary),
                allowances: new Prisma.Decimal(salary.allowances ?? 0),
                incentives: new Prisma.Decimal(salary.incentives ?? 0),
                paymentFrequency: salary.paymentFrequency,
                paymentMethod: salary.paymentMethod,
                effectiveDate: toDateOnly(salary.effectiveDate)!,
                status: salary.status,
                notes: salary.notes,
            },
            update: {
                salaryType: salary.salaryType,
                ...(salary.basicSalary !== undefined ? { basicSalary: salary.basicSalary == null ? null : new Prisma.Decimal(salary.basicSalary) } : {}),
                ...(salary.allowances !== undefined ? { allowances: new Prisma.Decimal(salary.allowances) } : {}),
                ...(salary.incentives !== undefined ? { incentives: new Prisma.Decimal(salary.incentives) } : {}),
                ...(salary.paymentFrequency !== undefined ? { paymentFrequency: salary.paymentFrequency } : {}),
                ...(salary.paymentMethod !== undefined ? { paymentMethod: salary.paymentMethod } : {}),
                ...(salary.effectiveDate !== undefined ? { effectiveDate: toDateOnly(salary.effectiveDate)! } : {}),
                ...(salary.status !== undefined ? { status: salary.status } : {}),
                ...(salary.notes !== undefined ? { notes: salary.notes } : {}),
            },
        });
    }

    if (input.commission) {
        const commission = input.commission;
        const config = await tx.staffCommissionConfig.upsert({
            where: { staffProfileId },
            create: {
                staffProfileId,
                enabled: commission.enabled,
                commissionType: commission.commissionType,
                defaultCommissionPercent: commission.defaultCommissionPercent === undefined
                    ? null
                    : new Prisma.Decimal(commission.defaultCommissionPercent),
                defaultFixedCommission: commission.defaultFixedCommission === undefined
                    ? null
                    : new Prisma.Decimal(commission.defaultFixedCommission),
                effectiveDate: toDateOnly(commission.effectiveDate)!,
                isActive: commission.isActive,
            },
            update: {
                enabled: commission.enabled,
                commissionType: commission.commissionType,
                ...(commission.defaultCommissionPercent !== undefined
                    ? { defaultCommissionPercent: new Prisma.Decimal(commission.defaultCommissionPercent) }
                    : {}),
                ...(commission.defaultFixedCommission !== undefined
                    ? { defaultFixedCommission: new Prisma.Decimal(commission.defaultFixedCommission) }
                    : {}),
                ...(commission.effectiveDate !== undefined ? { effectiveDate: toDateOnly(commission.effectiveDate)! } : {}),
                ...(commission.isActive !== undefined ? { isActive: commission.isActive } : {}),
            },
        });
        if (commission.rules !== undefined) {
            await tx.staffCommissionRule.deleteMany({ where: { configId: config.id } });
            if (rules.length) {
                await tx.staffCommissionRule.createMany({
                    data: rules.map((rule: any) => ({
                        configId: config.id,
                        serviceId: rule.serviceId,
                        categoryId: rule.categoryId,
                        rateType: rule.rateType,
                        rate: new Prisma.Decimal(rule.rate),
                    })),
                });
            }
        }
    }

    if (input.schedule) {
        const schedule = input.schedule;
        const current = await tx.staffWorkingSchedule.findUnique({ where: { staffProfileId } });
        const combined = { ...current, ...schedule };
        const timePairs = [
            [combined.shiftStartTime, combined.shiftEndTime, "Shift"],
            [combined.breakStartTime, combined.breakEndTime, "Break"],
        ];
        for (const [start, end, label] of timePairs) {
            if ((start && !end) || (!start && end) || (start && end && start >= end)) {
                throw { status: 400, code: "INVALID_STAFF_SCHEDULE", message: `${label} start and end times must be provided as a valid increasing pair.` };
            }
        }
        if ((combined.workingDays ?? []).some((day: string) => (combined.weeklyOffDays ?? []).includes(day))) {
            throw { status: 400, code: "INVALID_STAFF_SCHEDULE", message: "A day cannot be both a working day and a weekly off day." };
        }
        await tx.staffWorkingSchedule.upsert({
            where: { staffProfileId },
            create: { staffProfileId, ...schedule },
            update: schedule,
        });
    }
}

export const addStaffService = async (
    adminId: string,
    payload: any,
    adminRoles: string[] = [],
    transaction?: Prisma.TransactionClient,
) => {
    const requestedLocationId = payload.branchId || payload.salonId;
    const requestedLocation = await prisma.salon.findUnique({
        where: { id: requestedLocationId },
        select: {
            id: true,
            parentId: true,
            ownerId: true,
            isActive: true,
            parent: { select: { id: true, ownerId: true } },
        },
    });
    if (!requestedLocation || (isVendorUser(adminRoles) && !requestedLocation.isActive)) {
        throw { status: 400, code: "INVALID_STAFF_LOCATION", message: "Select an active Salon or Branch." };
    }
    const rootSalonId = requestedLocation.parent?.id ?? requestedLocation.id;
    if (payload.branchId) {
        const selectedSalon = await prisma.salon.findUnique({
            where: { id: payload.salonId },
            select: { id: true, parentId: true },
        });
        if (!selectedSalon || (selectedSalon.parentId ?? selectedSalon.id) !== rootSalonId) {
            throw { status: 400, code: "STAFF_LOCATION_SALON_MISMATCH", message: "The selected Branch must belong to the selected Salon." };
        }
    }
    const vendorId = requestedLocation.parent?.ownerId ?? requestedLocation.ownerId;
    if (isVendorUser(adminRoles) && vendorId !== adminId) {
        throw { status: 403, message: "Forbidden: You don't have permission for this salon" };
    }
    if (!await hasSalonPermission(rootSalonId, adminId, adminRoles)
        || (requestedLocationId !== rootSalonId && !await hasSalonPermission(requestedLocationId, adminId, adminRoles))) {
        throw { status: 403, message: "Forbidden: You don't have permission for this salon" };
    }
    const branchEnabled = await isBranchModuleEnabledForSalon(rootSalonId);
    const assignedSalonId = branchEnabled ? requestedLocationId : rootSalonId;

    const createStaff = async (tx: Prisma.TransactionClient) => {
        const assignedLocation = await tx.salon.findUnique({
            where: { id: assignedSalonId },
            select: { id: true, isActive: true, parentId: true, ownerId: true },
        });
        if (!assignedLocation || (isVendorUser(adminRoles) && !assignedLocation.isActive)) {
            throw { status: 400, code: "INVALID_STAFF_LOCATION", message: "Select an active Salon or Branch." };
        }

        let staffUserId = payload.user.id;
        if (staffUserId) {
            const existingUser = await tx.user.findUnique({ where: { id: staffUserId }, select: { id: true } });
            if (!existingUser) throw { status: 404, message: "User not found" };
        } else {
            const existing = await tx.user.findFirst({
                where: {
                    OR: [
                        { email: { equals: payload.user.email, mode: "insensitive" } },
                        { phone: payload.user.phone, countryCode: payload.user.countryCode || "+91" },
                    ],
                },
                select: { id: true },
            });
            if (existing) throw { status: 409, message: "A user with this email or phone number already exists" };
            const hashedPassword = await bcrypt.hash(payload.user.password || "Staff@123", 10);
            const newUser = await tx.user.create({
                data: {
                    firstName: payload.user.firstName,
                    lastName: payload.user.lastName,
                    email: payload.user.email.trim().toLowerCase(),
                    phone: payload.user.phone,
                    countryCode: payload.user.countryCode || "+91",
                    password: hashedPassword,
                    gender: payload.user.gender,
                    dob: payload.user.dob ? toDateOnly(payload.user.dob) : undefined,
                },
                select: { id: true },
            });
            staffUserId = newUser.id;
        }

        const staffRole = await tx.role.upsert({
            where: { name: "STAFF" },
            update: {},
            create: { name: "STAFF" },
            select: { id: true },
        });
        await tx.userRole.upsert({
            where: { userId_roleId: { userId: staffUserId, roleId: staffRole.id } },
            update: {},
            create: { userId: staffUserId, roleId: staffRole.id },
        });
        const staffProfileInput = payload.profile;
        const profileData = buildStaffProfileData(staffProfileInput);
        const staffProfile = await ensureStaffProfile(
            tx,
            staffUserId,
            vendorId,
            toDateOnly(staffProfileInput?.employment?.joiningDate) ?? new Date(),
        );
        if (Object.keys(profileData).length) {
            await tx.staffProfile.update({ where: { id: staffProfile.id }, data: profileData });
        }
        if (staffProfileInput) {
            await persistStaffProfileRelations(tx, staffProfile.id, vendorId, staffProfileInput);
        }
        const created = await tx.salonStaff.create({
            data: {
                userId: staffUserId,
                salonId: assignedSalonId,
                staffProfileId: staffProfile.id,
                role: payload.role,
                staffRoleId: payload.staffRoleId,
                isActive: payload.isActive ?? true,
                createdById: adminId,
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
        if (staffProfileInput?.bankDetails) {
            await saveStaffBankDetails(tx, created.id, staffProfileInput.bankDetails);
        }
        const isBranch = Boolean(created.salon.parent);
        return {
            ...created,
            mainSalonId: isBranch ? created.salon.parent!.id : created.salon.id,
            branchId: isBranch ? created.salon.id : null,
            branch: isBranch ? { id: created.salon.id, name: created.salon.name } : null,
        };
    };
    const createdStaff = transaction ? await createStaff(transaction) : await prisma.$transaction(createStaff);
    if (!transaction) publishStaffCreatedEvents(createdStaff);
    return createdStaff;
};

export const publishStaffCreatedEvents = (createdStaff: any) => {
    const branchId = createdStaff.salon.parentId ? createdStaff.salon.id : null;
    publishStaffStatusChanged({
        salonId: createdStaff.salon.parentId ?? createdStaff.salon.id,
        branchId,
        staffId: createdStaff.id,
        isActive: createdStaff.isActive,
        accountStatusChanged: true,
    });
    if (createdStaff.isActive) {
        publishSlotAvailabilityUpdated({
            salonId: createdStaff.salon.parentId ?? createdStaff.salon.id,
            branchId,
            staffId: createdStaff.id,
            date: currentSalonDate(),
            status: "UPDATED",
        });
    }
};

export const updateStaffService = async (staffId: string, adminId: string, payload: any, adminRoles: string[] = []) => {
    const staff = await prisma.salonStaff.findUnique({
        where: { id: staffId },
        include: {
            user: { select: { firstName: true, lastName: true } },
            salon: { select: { id: true, parentId: true, ownerId: true, parent: { select: { ownerId: true } } } },
        },
    });
    if (!staff) throw { status: 404, message: "Staff record not found" };

    const hasPermission = await hasSalonPermission(staff.salonId, adminId, adminRoles);
    if (!hasPermission) {
        throw { status: 403, message: "Forbidden: You don't have permission to update this staff" };
    }

    const targetSalonId = payload.branchId === null
        ? payload.salonId ?? staff.salon.parentId ?? staff.salonId
        : payload.branchId ?? payload.salonId;
    if (targetSalonId !== undefined && !await hasSalonPermission(targetSalonId, adminId, adminRoles)) {
        throw { status: 403, code: "STAFF_LOCATION_ACCESS_DENIED", message: "You don't have permission to assign this Staff member to that Salon or Branch." };
    }

    const updatedStaff = await prisma.$transaction(async (tx) => {
        let assignedSalonId = staff.salonId;
        const currentRootId = staff.salon.parentId ?? staff.salonId;
        const branchEnabled = await isBranchModuleEnabledForSalon(currentRootId);
        if (targetSalonId !== undefined) {
            const target = await tx.salon.findUnique({
                where: { id: targetSalonId },
                select: {
                    id: true,
                    parentId: true,
                    isActive: true,
                    ownerId: true,
                    parent: { select: { ownerId: true } },
                },
            });
            if (!target || !target.isActive) {
                throw { status: 400, code: "INVALID_STAFF_LOCATION", message: "Select an active Salon or Branch." };
            }
            if (isVendorUser(adminRoles) && target.ownerId !== adminId && target.parent?.ownerId !== adminId) {
                throw { status: 403, code: "STAFF_LOCATION_ACCESS_DENIED", message: "You don't have permission to assign this Staff member to that Salon or Branch." };
            }
            const targetRootId = target.parentId ?? target.id;
            if (targetRootId !== currentRootId) {
                throw { status: 400, code: "STAFF_LOCATION_SALON_MISMATCH", message: "The selected Branch must belong to the Staff member's Salon." };
            }
            const normalizedTargetId = branchEnabled ? target.id : targetRootId;
            const duplicateAssignment = await tx.salonStaff.findFirst({
                where: { userId: staff.userId, salonId: normalizedTargetId, id: { not: staffId } },
                select: { id: true },
            });
            if (duplicateAssignment) {
                throw { status: 409, code: "STAFF_ALREADY_ASSIGNED", message: "This Staff member is already assigned to the selected Salon or Branch." };
            }
            assignedSalonId = normalizedTargetId;
        }

        const updated = await tx.salonStaff.update({
            where: { id: staffId },
            data: {
                ...(payload.role !== undefined ? { role: payload.role } : {}),
                ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
                ...(payload.staffRoleId !== undefined ? { staffRoleId: payload.staffRoleId } : {}),
                salonId: assignedSalonId,
                updatedById: adminId,
            },
            include: {
                user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, isActive: true } },
                salon: { include: { parent: { select: { id: true, name: true } } } },
                staffProfile: true,
            },
        });
        if (payload.user) {
            const userData = {
                ...(payload.user.firstName !== undefined ? { firstName: payload.user.firstName } : {}),
                ...(payload.user.lastName !== undefined ? { lastName: payload.user.lastName } : {}),
                ...(payload.user.email !== undefined ? { email: payload.user.email.trim().toLowerCase() } : {}),
                ...(payload.user.phone !== undefined ? { phone: payload.user.phone } : {}),
                ...(payload.user.countryCode !== undefined ? { countryCode: payload.user.countryCode } : {}),
                ...(payload.user.gender !== undefined ? { gender: payload.user.gender } : {}),
                ...(payload.user.dob !== undefined ? { dob: payload.user.dob ? toDateOnly(payload.user.dob) : null } : {}),
            };
            if (Object.keys(userData).length) {
                await tx.user.update({ where: { id: staff.userId }, data: userData });
            }
        }
        const vendorId = staff.salon.parent?.ownerId ?? staff.salon.ownerId;
        if (payload.profile) {
            const profile = staff.staffProfileId
                ? { id: staff.staffProfileId }
                : await tx.staffProfile.findUnique({
                    where: { vendorId_staffUserId: { vendorId, staffUserId: staff.userId } },
                    select: { id: true },
                });
            if (!profile) throw { status: 404, code: "STAFF_PROFILE_NOT_FOUND", message: "Staff profile not found." };
            await tx.staffProfile.update({ where: { id: profile.id }, data: buildStaffProfileData(payload.profile) });
            await persistStaffProfileRelations(tx, profile.id, vendorId, payload.profile);
            if (payload.profile.bankDetails) {
                await saveStaffBankDetails(
                    tx,
                    staff.id,
                    payload.profile.bankDetails,
                    `${staff.user.firstName} ${staff.user.lastName || ""}`.trim(),
                );
            }
        }
        const updatedProfile = await tx.staffProfile.findUnique({
            where: { vendorId_staffUserId: { vendorId, staffUserId: staff.userId } },
            include: {
                serviceAssignments: { include: { service: { select: { id: true, name: true, categoryId: true } } } },
                workingSchedule: true,
            },
        });
        const isBranch = Boolean(updated.salon.parent);
        return {
            ...updated,
            staffProfile: updatedProfile,
            mainSalonId: isBranch ? updated.salon.parent!.id : updated.salon.id,
            branchId: isBranch ? updated.salon.id : null,
            branch: isBranch ? { id: updated.salon.id, name: updated.salon.name } : null,
            user: payload.user ? await tx.user.findUniqueOrThrow({
                where: { id: staff.userId },
                select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, isActive: true },
            }) : updated.user,
        };
    });
    const branchId = updatedStaff.salon.parentId ? updatedStaff.salon.id : null;
    publishStaffStatusChanged({
        salonId: updatedStaff.salon.parentId ?? updatedStaff.salon.id,
        branchId,
        staffId: updatedStaff.id,
        isActive: updatedStaff.isActive,
        accountStatusChanged: payload.isActive !== undefined && payload.isActive !== staff.isActive,
    });
    if (payload.isActive !== undefined || payload.profile?.schedule) {
        publishSlotAvailabilityUpdated({
            salonId: updatedStaff.salon.parentId ?? updatedStaff.salon.id,
            branchId,
            staffId: updatedStaff.id,
            date: currentSalonDate(),
            status: updatedStaff.isActive ? "UPDATED" : "INACTIVE",
        });
    }
    return updatedStaff;
};

export const getStaffByIdService = async (staffId: string, userId: string, roles: string[] = []) => {
    const staff = await prisma.salonStaff.findUnique({
        where: { id: staffId },
        include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, isActive: true } },
            salon: { include: { parent: { select: { id: true, name: true } } } },
            staffRole: true,
            staffProfile: {
                include: {
                    workingSchedule: true,
                    serviceAssignments: {
                        include: {
                            service: { select: { id: true, name: true, categoryId: true, salonId: true, isActive: true } },
                        },
                    },
                },
            },
        },
    });
    if (!staff) throw { status: 404, message: "Staff record not found" };
    if (!await hasSalonPermission(staff.salonId, userId, roles)) {
        throw { status: 404, message: "Staff record not found" };
    }
    const isBranch = Boolean(staff.salon.parent);
    return {
        ...staff,
        mainSalonId: isBranch ? staff.salon.parent!.id : staff.salon.id,
        branchId: isBranch ? staff.salon.id : null,
        branch: isBranch ? { id: staff.salon.id, name: staff.salon.name } : null,
    };
};

// Keep historical bookings, attendance, and reviews intact by deactivating
// the salon membership instead of deleting the staff record.
export const deleteStaffService = async (staffId: string, adminId: string, adminRoles: string[] = []) => {
    const staff = await prisma.salonStaff.findUnique({
        where: { id: staffId },
        select: { id: true, salonId: true, isActive: true, salon: { select: { id: true, parentId: true } } },
    });
    if (!staff) throw { status: 404, message: "Staff record not found" };
    if (!await hasSalonPermission(staff.salonId, adminId, adminRoles)) {
        throw { status: 403, message: "Forbidden: You don't have permission to delete this staff" };
    }
    const updated = await prisma.salonStaff.update({
        where: { id: staffId },
        data: { isActive: false, updatedById: adminId },
    });
    if (staff.isActive) {
        publishStaffStatusChanged({
            salonId: staff.salon.parentId ?? staff.salon.id,
            branchId: staff.salon.parentId ? staff.salon.id : null,
            staffId,
            isActive: false,
            accountStatusChanged: true,
        });
        publishSlotAvailabilityUpdated({
            salonId: staff.salon.parentId ?? staff.salon.id,
            branchId: staff.salon.parentId ? staff.salon.id : null,
            staffId,
            date: currentSalonDate(),
            status: "INACTIVE",
        });
    }
    return updated;
};

export const getAllStaffService = async (adminId: string, adminRoles: string[] = [], query: any = {}) => {
    const isAdmin = adminRoles.includes(APP_CONSTANTS.ROLES.ADMIN) || adminRoles.includes("SUPER_ADMIN");
    const isVendor = isVendorUser(adminRoles);
    const branchModuleEnabled = isAdmin
        ? true
        : query.salonId
            ? await isBranchModuleEnabledForSalon(query.salonId)
            : query.branchId
                ? await isBranchModuleEnabledForSalon(query.branchId)
                : await isBranchModuleEnabledForActor({ userId: adminId, roles: adminRoles });
    let salonFilterId = query.salonId;
    const branchFilterId = branchModuleEnabled ? query.branchId : undefined;
    if (!branchModuleEnabled && salonFilterId) {
        const selectedSalon = await prisma.salon.findUnique({
            where: { id: salonFilterId },
            select: { id: true, parentId: true },
        });
        if (selectedSalon?.parentId) salonFilterId = selectedSalon.parentId;
    }
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const search = typeof query.search === "string" ? query.search.trim() : "";
    const now = new Date();
    const monthStart = query.month ? new Date(`${query.month}-01T00:00:00.000Z`) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const monthEnd = query.month
        ? new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1) - 1)
        : now;
    const bookingStart = query.startDate ? new Date(`${query.startDate}T00:00:00.000Z`) : monthStart;
    const bookingEnd = query.endDate ? new Date(`${query.endDate}T23:59:59.999Z`) : monthEnd;
    const attendanceStart = query.attendanceStartDate ? new Date(`${query.attendanceStartDate}T00:00:00.000Z`) : bookingStart;
    const attendanceEnd = query.attendanceEndDate ? new Date(`${query.attendanceEndDate}T23:59:59.999Z`) : bookingEnd;
    const sortOrder = query.sortOrder === "asc" ? "asc" : "desc";
    const orderBy: any = query.sortBy === "name"
        ? { user: { firstName: sortOrder } }
        : query.sortBy === "designation"
            ? { staffRole: { name: sortOrder } }
            : query.sortBy === "status"
                ? { isActive: sortOrder }
                : { createdAt: sortOrder };
    const assignedSalonIds = !isAdmin && !isVendor
        ? (await prisma.salonStaff.findMany({
            where: { userId: adminId, isActive: true },
            select: { salonId: true },
        })).map(({ salonId }) => salonId)
        : [];

    // Reject a vendor's attempt to probe another owner's location before
    // querying staff. The scope predicate below remains the defense-in-depth
    // check applied to both the data and count queries.
    if (!isAdmin) {
        for (const locationId of [query.salonId, query.branchId].filter(Boolean)) {
            if (!await hasSalonPermission(locationId, adminId, adminRoles)) {
                throw { status: 403, message: "Forbidden: You don't have permission for this salon or branch" };
            }
        }
    }

    const searchCondition = search ? {
        OR: [
            { user: { firstName: { contains: search, mode: "insensitive" } } },
            { user: { lastName: { contains: search, mode: "insensitive" } } },
            { user: { email: { contains: search, mode: "insensitive" } } },
            { user: { phone: { contains: search, mode: "insensitive" } } },
            { staffProfile: { employeeId: { contains: search, mode: "insensitive" } } },
            { staffProfile: { designation: { contains: search, mode: "insensitive" } } },
            { role: { contains: search, mode: "insensitive" } },
            { staffRole: { name: { contains: search, mode: "insensitive" } } },
        ],
    } : {};
    const where: any = {
        AND: [
            isVendor ? {
                OR: [
                    { salon: { ownerId: adminId } },
                    { salon: { parent: { ownerId: adminId } } }
                ]
            } : !isAdmin ? { salonId: { in: assignedSalonIds } } : {},
            // A branch is represented by a child Salon. When both filters are
            // present, branchId is the membership location and salonId is its
            // parent; otherwise salonId retains the legacy direct filter.
            salonFilterId && !branchFilterId
                ? branchModuleEnabled
                    ? { salonId: salonFilterId }
                    : { OR: [{ salonId: salonFilterId }, { salon: { parentId: salonFilterId } }] }
                : {},
            branchFilterId ? {
                salonId: branchFilterId,
                ...(salonFilterId ? { salon: { parentId: salonFilterId } } : {}),
            } : {},
            query.status ? { isActive: query.status === "ACTIVE" } : {},
            query.role ? { role: { equals: query.role, mode: "insensitive" } } : {},
            query.designation ? {
                OR: [
                    { staffRole: { name: { equals: query.designation, mode: "insensitive" } } },
                    { staffProfile: { designation: { equals: query.designation, mode: "insensitive" } } },
                ],
            } : {},
            searchCondition,
        ],
    };

    const [items, total] = await Promise.all([
        prisma.salonStaff.findMany({
            where,
            skip: (page - 1) * limit,
            take: limit,
        include: { 
            user: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                    phone: true,
                    countryCode: true,
                    isActive: true,
                }
            }, 
            salon: {
                select: {
                    id: true,
                    name: true,
                    parentId: true,
                    parent: { select: { id: true, name: true } }
                }
            },
            createdBy: {
                select: { firstName: true, lastName: true }
            },
            updatedBy: {
                select: { firstName: true, lastName: true }
            },
            staffRole: { select: { id: true, name: true } },
            staffProfile: {
                select: {
                    employeeId: true,
                    profilePhotoUrl: true,
                    designation: true,
                    employmentStatus: true,
                    joiningDate: true,
                },
            },
        },
            orderBy,
        }),
        prisma.salonStaff.count({ where }),
    ]);

    const staffIds = items.map((item) => item.id);
    const [bookingRows, reviewRows, attendanceRows] = staffIds.length ? await Promise.all([
        prisma.booking.groupBy({
            by: ["staffId", "status"],
            where: { staffId: { in: staffIds }, bookingDate: { gte: bookingStart, lte: bookingEnd } },
            _count: { _all: true },
            _sum: { totalPaid: true },
        }),
        prisma.review.groupBy({
            by: ["staffId"],
            where: { staffId: { in: staffIds }, status: { in: ["APPROVED", "PUBLISHED"] }, visibility: "PUBLIC" },
            _count: { _all: true },
            _avg: { rating: true },
        }),
        prisma.attendance.groupBy({
            by: ["staffId", "status"],
            where: { staffId: { in: staffIds }, date: { gte: attendanceStart, lte: attendanceEnd } },
            _count: { _all: true },
        }),
    ]) : [[], [], []] as const;

    const bookingPerformance = new Map<string, { totalBookings: number; completedBookings: number; cancelledBookings: number; pendingBookings: number; monthlyRevenue: number }>();
    for (const row of bookingRows) {
        if (!row.staffId) continue;
        const current = bookingPerformance.get(row.staffId) ?? { totalBookings: 0, completedBookings: 0, cancelledBookings: 0, pendingBookings: 0, monthlyRevenue: 0 };
        const count = row._count._all;
        current.totalBookings += count;
        if (row.status === "DONE") {
            current.completedBookings += count;
            // totalPaid reflects only completed payments in the existing flow.
            current.monthlyRevenue += Number(row._sum.totalPaid ?? 0);
        } else if (row.status === "CANCELLED" || row.status === "NO_SHOW") current.cancelledBookings += count;
        else if (row.status === "PENDING") current.pendingBookings += count;
        bookingPerformance.set(row.staffId, current);
    }
    const reviewPerformance = new Map(reviewRows.filter((row) => row.staffId).map((row) => [row.staffId!, { rating: Number(row._avg.rating ?? 0), reviewCount: row._count._all }]));
    const attendancePerformance = new Map<string, { applicable: number; present: number }>();
    for (const row of attendanceRows) {
        const current = attendancePerformance.get(row.staffId) ?? { applicable: 0, present: 0 };
        current.applicable += row._count._all;
        current.present += row.status === "PRESENT" ? row._count._all : row.status === "HALF_DAY" ? row._count._all * 0.5 : 0;
        attendancePerformance.set(row.staffId, current);
    }

    const totalPages = Math.ceil(total / limit);
    return {
        items: items.map((item) => {
            const bookings = bookingPerformance.get(item.id) ?? { totalBookings: 0, completedBookings: 0, cancelledBookings: 0, pendingBookings: 0, monthlyRevenue: 0 };
            const reviews = reviewPerformance.get(item.id) ?? { rating: 0, reviewCount: 0 };
            const attendance = attendancePerformance.get(item.id) ?? { applicable: 0, present: 0 };
            const isBranch = Boolean(item.salon.parentId);
            return {
                ...item,
                name: `${item.user.firstName} ${item.user.lastName || ""}`.trim(),
                firstName: item.user.firstName,
                lastName: item.user.lastName,
                email: item.user.email,
                phone: item.user.phone,
                avatar: item.staffProfile?.profilePhotoUrl ?? null,
                employeeId: item.staffProfile?.employeeId ?? null,
                designation: item.staffProfile?.designation ?? item.staffRole?.name ?? item.role ?? null,
                employmentStatus: item.staffProfile?.employmentStatus ?? null,
                joiningDate: item.staffProfile?.joiningDate ?? null,
                status: item.isActive && item.user.isActive !== false ? "ACTIVE" : "INACTIVE",
                salon: isBranch ? item.salon.parent : { id: item.salon.id, name: item.salon.name },
                branch: isBranch ? { id: item.salon.id, name: item.salon.name } : null,
                commission: { percentage: 0, source: "none" },
                performance: {
                    ...bookings,
                    rating: Math.round(reviews.rating * 10) / 10,
                    reviewCount: reviews.reviewCount,
                    attendancePercentage: attendance.applicable ? Math.round((attendance.present / attendance.applicable) * 100) : 0,
                },
            };
        }),
        pagination: {
            page,
            limit,
            total,
            totalPages,
            hasNextPage: page < totalPages,
            hasPreviousPage: page > 1 && totalPages > 0,
        },
    };
};

export const getStaffFilterOptionsService = async (userId: string, roles: string[] = []) => {
    const isAdmin = roles.includes(APP_CONSTANTS.ROLES.ADMIN) || roles.includes("SUPER_ADMIN");
    const isVendor = isVendorUser(roles);
    const salonScope: any = isAdmin ? {} : {
        OR: [
            ...(isVendor ? [{ ownerId: userId }, { parent: { ownerId: userId } }] : []),
            { staff: { some: { userId, isActive: true } } },
        ],
    };
    const salons = await prisma.salon.findMany({
        where: salonScope,
        select: { id: true, name: true, parentId: true, parent: { select: { id: true, name: true } } },
        orderBy: { name: "asc" },
    });
    const locationIds = salons.map((salon) => salon.id);
    const staff = locationIds.length ? await prisma.salonStaff.findMany({
        where: { salonId: { in: locationIds } },
        select: { role: true, staffRole: { select: { name: true } } },
    }) : [];
    return {
        salons: salons.filter((salon) => !salon.parentId).map(({ id, name }) => ({ id, name })),
        branches: salons.filter((salon) => salon.parentId).map(({ id, name, parentId }) => ({ id, name, salonId: parentId })),
        statuses: ["ACTIVE", "INACTIVE"],
        roles: [...new Set(staff.map((member) => member.role).filter(Boolean))].sort(),
        designations: [...new Set(staff.map((member) => member.staffRole?.name).filter(Boolean))].sort(),
    };
};

export const getAdminStaffService = async (query: any = {}, exportAll = false) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const where: any = { ...(query.salonId && { salonId: query.salonId }), ...(query.status && { isActive: query.status === 'ACTIVE' }) };
    if (query.branchId) where.salon = { id: query.branchId };
    if (query.country || query.city || query.state) where.salon = { ...(where.salon || {}), address: { ...(query.country && { country: { equals: query.country, mode: 'insensitive' } }), ...(query.city && { city: { equals: query.city, mode: 'insensitive' } }), ...(query.state && { state: { equals: query.state, mode: 'insensitive' } }) } };
    if (query.search) where.user = { OR: [{ firstName: { contains: query.search, mode: 'insensitive' } }, { lastName: { contains: query.search, mode: 'insensitive' } }, { email: { contains: query.search, mode: 'insensitive' } }, { phone: { contains: query.search, mode: 'insensitive' } }] };
    const [items, total] = await Promise.all([
        prisma.salonStaff.findMany({ where, ...(exportAll ? {} : { skip: (page - 1) * limit, take: limit }), orderBy: { createdAt: 'desc' }, include: { user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, gender: true } }, salon: { select: { id: true, name: true, parentId: true, isActive: true, address: true, parent: { select: { id: true, name: true } } } } } }),
        prisma.salonStaff.count({ where }),
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

export const markAttendanceService = async (
    staffId: string,
    dateString: string,
    status: AttendanceStatus,
    adminId: string,
    adminRoles: string[] = []
) => {
    // verify marker user exists
    const markerExists = await prisma.user.findUnique({ where: { id: adminId } });
    if (!markerExists) {
        throw { status: 401, message: "Unauthorized: Marking user does not exist. Please log out and log in again." };
    }

    // verify permission
    const staff = await prisma.salonStaff.findUnique({ where: { id: staffId }});
    if (!staff) throw { status: 404, message: "Staff not found" };

    const hasPermission = await hasSalonPermission(staff.salonId, adminId, adminRoles);
    if (!hasPermission) {
        throw { status: 403, message: "Forbidden: You don't have permission to mark attendance for this staff" };
    }

    const date = new Date(dateString);

    const attendance = await prisma.attendance.upsert({
        where: {
            staffId_date: {
                staffId,
                date,
            },
        },
        update: {
            status,
            markedById: adminId,
        },
        create: {
            staffId,
            date,
            status,
            markedById: adminId,
        },
    });

    return attendance;
};

type AttendanceListFilters = {
    vendorId?: string;
    salonId?: string;
    branchId?: string;
    staffId?: string;
    status?: AttendanceStatus;
    search?: string;
    date?: string;
    month?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
};

const attendancePage = (page: number, limit: number, total: number) => ({
    page,
    limit,
    total,
    totalPages: total ? Math.ceil(total / limit) : 0,
    hasNextPage: page * limit < total,
    hasPreviousPage: page > 1,
});

const utcDay = (value: string) => new Date(`${value}T00:00:00.000Z`);

async function validateAttendanceHierarchy(filters: AttendanceListFilters, userId: string, roles: string[], isAdmin: boolean) {
    const vendorId = filters.vendorId;
    if (vendorId) {
        const vendor = await prisma.user.findFirst({
            where: { id: vendorId, roles: { some: { role: { name: APP_CONSTANTS.ROLES.VENDOR } } } },
            select: { id: true },
        });
        if (!vendor) throw { status: 400, message: "Vendor not found" };
        if (!isAdmin && vendorId !== userId) throw { status: 403, message: "Forbidden: You can only access your own attendance" };
    }

    const effectiveVendorId = isAdmin ? vendorId : userId;
    if (!isAdmin && !roles.includes(APP_CONSTANTS.ROLES.VENDOR)) {
        throw { status: 403, message: "Forbidden: Attendance access denied" };
    }

    let salon: { id: string; ownerId: string; parentId: string | null } | null = null;
    if (filters.salonId) {
        salon = await prisma.salon.findUnique({
            where: { id: filters.salonId },
            select: { id: true, ownerId: true, parentId: true },
        });
        if (!salon) throw { status: 400, message: "Salon not found" };
        if (effectiveVendorId && salon.ownerId !== effectiveVendorId && !await prisma.salon.findFirst({
            where: { id: salon.id, parent: { ownerId: effectiveVendorId } },
            select: { id: true },
        })) {
            throw { status: isAdmin ? 400 : 403, message: "Salon does not belong to the selected vendor" };
        }
        if (!isAdmin && !await hasSalonPermission(salon.id, userId, roles)) {
            throw { status: 403, message: "Forbidden: Access denied" };
        }
    }

    let branch: { id: string; ownerId: string; parentId: string | null } | null = null;
    if (filters.branchId) {
        branch = await prisma.salon.findUnique({
            where: { id: filters.branchId },
            select: { id: true, ownerId: true, parentId: true },
        });
        if (!branch || !branch.parentId) throw { status: 400, message: "Branch not found" };
        if (salon && branch.parentId !== salon.id) throw { status: 400, message: "Branch does not belong to the selected salon" };
        if (effectiveVendorId && branch.ownerId !== effectiveVendorId && !await prisma.salon.findFirst({
            where: { id: branch.id, parent: { ownerId: effectiveVendorId } },
            select: { id: true },
        })) {
            throw { status: isAdmin ? 400 : 403, message: "Branch does not belong to the selected vendor" };
        }
        if (!isAdmin && !await hasSalonPermission(branch.id, userId, roles)) {
            throw { status: 403, message: "Forbidden: Access denied" };
        }
    }

    if (filters.staffId) {
        const staff = await prisma.salonStaff.findUnique({
            where: { id: filters.staffId },
            select: { id: true, salonId: true, salon: { select: { ownerId: true, parentId: true } } },
        });
        if (!staff) throw { status: 400, message: "Staff not found" };
        if (branch && staff.salonId !== branch.id) throw { status: 400, message: "Staff does not belong to the selected branch" };
        if (salon && staff.salonId !== salon.id && staff.salon.parentId !== salon.id) {
            throw { status: 400, message: "Staff does not belong to the selected salon" };
        }
        if (effectiveVendorId && staff.salon.ownerId !== effectiveVendorId && !await prisma.salon.findFirst({
            where: { id: staff.salonId, parent: { ownerId: effectiveVendorId } },
            select: { id: true },
        })) {
            throw { status: isAdmin ? 400 : 403, message: "Staff does not belong to the selected vendor" };
        }
    }
}

export const getSalonAttendanceService = async (
    salonIdOrFilters: string | AttendanceListFilters | undefined,
    adminId: string,
    adminRoles: string[] = [],
    startDate?: string,
    endDate?: string,
) => {
    const filters: AttendanceListFilters = typeof salonIdOrFilters === "string"
        ? { salonId: salonIdOrFilters, startDate, endDate }
        : salonIdOrFilters ?? {};
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 20));
    const isAdmin = adminRoles.includes(APP_CONSTANTS.ROLES.ADMIN) || adminRoles.includes("SUPER_ADMIN");
    const isVendor = adminRoles.includes(APP_CONSTANTS.ROLES.VENDOR);
    if (!isAdmin && !isVendor) throw { status: 403, message: "Forbidden: Attendance access denied" };
    await validateAttendanceHierarchy(filters, adminId, adminRoles, isAdmin);

    const vendorId = isAdmin ? filters.vendorId : adminId;
    const staffConditions: any[] = [];
    if (filters.staffId) staffConditions.push({ id: filters.staffId });
    if (filters.branchId) staffConditions.push({ salonId: filters.branchId });
    if (filters.salonId && !filters.branchId) {
        staffConditions.push({ OR: [{ salonId: filters.salonId }, { salon: { parentId: filters.salonId } }] });
    }
    if (vendorId) {
        staffConditions.push({
            OR: [
                { salon: { ownerId: vendorId } },
                { salon: { parent: { ownerId: vendorId } } },
            ],
        });
    }
    if (filters.search) {
        staffConditions.push({
            user: {
                OR: [
                    { firstName: { contains: filters.search, mode: "insensitive" } },
                    { lastName: { contains: filters.search, mode: "insensitive" } },
                    { email: { contains: filters.search, mode: "insensitive" } },
                    { phone: { contains: filters.search, mode: "insensitive" } },
                ],
            },
        });
    }
    if (filters.branchId && filters.salonId) staffConditions.push({ salon: { parentId: filters.salonId } });
    const staffWhere: any = staffConditions.length ? { AND: staffConditions } : {};

    const start = [
        filters.date ? utcDay(filters.date) : undefined,
        filters.month ? utcDay(`${filters.month}-01`) : undefined,
        filters.startDate ? utcDay(filters.startDate) : undefined,
    ].filter((value): value is Date => Boolean(value)).sort((a, b) => b.getTime() - a.getTime())[0];
    const endExclusiveCandidates = [
        filters.date ? new Date(utcDay(filters.date).getTime() + 86400000) : undefined,
        filters.month ? (() => {
            const [year, month] = filters.month!.split("-").map(Number);
            return new Date(Date.UTC(year, month, 1));
        })() : undefined,
        filters.endDate ? new Date(utcDay(filters.endDate).getTime() + 86400000) : undefined,
    ].filter((value): value is Date => Boolean(value)).sort((a, b) => a.getTime() - b.getTime())[0];

    const where: any = {
        staff: staffWhere,
        ...(filters.status ? { status: filters.status } : {}),
        ...(start || endExclusiveCandidates ? {
            date: {
                ...(start ? { gte: start } : {}),
                ...(endExclusiveCandidates ? { lt: endExclusiveCandidates } : {}),
            },
        } : {}),
    };
    const [attendances, total] = await Promise.all([
        prisma.attendance.findMany({
            where,
            skip: (page - 1) * limit,
            take: limit,
            include: {
                staff: {
                    include: {
                        user: { select: { firstName: true, lastName: true } },
                        salon: { select: { id: true, name: true, parentId: true, ownerId: true } },
                    },
                },
            },
            orderBy: { date: "asc" },
        }),
        prisma.attendance.count({ where }),
    ]);
    return { attendances, pagination: attendancePage(page, limit, total) };
};

export const getMyAttendanceService = async (userId: string) => {
    const staffRecords = await prisma.salonStaff.findMany({
        where: { userId },
        select: { id: true },
    });

    const staffIds = staffRecords.map((s) => s.id);

    return prisma.attendance.findMany({
        where: {
            staffId: { in: staffIds },
        },
        orderBy: { date: "desc" },
    });
};

export const getMyProfileService = async (userId: string) => {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
            staffIn: {
                where: { isActive: true },
                orderBy: { createdAt: "asc" },
                include: {
                    salon: { include: { address: true } },
                    staffRole: true,
                    staffProfile: {
                        include: {
                            commissionConfig: true,
                            workingSchedule: true,
                            serviceAssignments: { include: { service: { select: { name: true } } } },
                        },
                    },
                }
            }
        }
    });

    if (!user) throw { status: 404, message: "User not found" };

    const staffRecord = user.staffIn[0];
    const salon = staffRecord?.salon;
    const profile = staffRecord?.staffProfile;
    const schedule = profile?.workingSchedule;
    const addressStr = salon?.address
        ? `${salon.address.line1}${salon.address.line2 ? ', ' + salon.address.line2 : ''}, ${salon.address.city}, ${salon.address.state}, ${salon.address.country} - ${salon.address.pincode}`
        : null;
    const [reviewSummary, postCount, likeCount] = staffRecord ? await Promise.all([
        prisma.review.aggregate({
            where: { staffId: staffRecord.id, status: { in: ["APPROVED", "PUBLISHED"] }, visibility: "PUBLIC" },
            _count: { _all: true },
            _avg: { rating: true },
        }),
        prisma.feedPost.count({ where: { staffId: staffRecord.id, status: { not: "DELETED" } } }),
        prisma.feedPostLike.count({ where: { post: { staffId: staffRecord.id } } }),
    ]) : [{ _count: { _all: 0 }, _avg: { rating: null } }, 0, 0];
    const commissionPercent = profile?.commissionConfig?.enabled
        ? Number(profile.commissionConfig.defaultCommissionPercent ?? 0)
        : 0;
    const completedRequiredFields = [user.firstName, user.lastName, user.phone, profile?.joiningDate].filter(Boolean).length;

    return {
        id: user.id,
        staffId: staffRecord?.id || null,
        firstName: user.firstName,
        lastName: user.lastName,
        name: `${user.firstName} ${user.lastName || ''}`.trim(),
        email: user.email,
        phone: user.phone,
        countryCode: user.countryCode,
        gender: user.gender,
        dateOfBirth: user.dob,
        avatar: profile?.profilePhotoUrl ?? null,
        designation: profile?.designation ?? staffRecord?.staffRole?.name ?? staffRecord?.role ?? null,
        role: "STAFF",
        status: profile?.employmentStatus ?? (user.isActive ? "ACTIVE" : "INACTIVE"),
        salon: salon ? {
            id: salon.id,
            name: salon.name,
            address: addressStr,
            city: salon.address?.city ?? null,
            state: salon.address?.state ?? null,
            country: salon.address?.country ?? null,
            pincode: salon.address?.pincode ?? null,
            timings: salon.timings
        } : null,
        specializations: [...new Set([profile?.specialization, ...(profile?.skills ?? [])].filter(Boolean))],
        experience: profile?.experienceYears ? `${profile.experienceYears.toString()} years` : null,
        commissionRate: commissionPercent ? `${commissionPercent}%` : null,
        commissionRateNumber: commissionPercent / 100,
        rating: Number(reviewSummary._avg.rating ?? 0),
        totalReviews: reviewSummary._count._all,
        profileCompletion: Math.round(completedRequiredFields / 4 * 100),
        availability: schedule?.workingDays.join(", ") ?? null,
        workingHours: schedule?.shiftStartTime && schedule?.shiftEndTime
            ? `${schedule.shiftStartTime} - ${schedule.shiftEndTime}`
            : null,
        breakHours: schedule?.breakStartTime && schedule?.breakEndTime
            ? `${schedule.breakStartTime} - ${schedule.breakEndTime}`
            : null,
        bio: profile?.bio ?? null,
        stats: {
            followers: 0,
            following: 0,
            totalPosts: postCount,
            totalLikes: likeCount,
            totalViews: 0
        },
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
    };
};

export const getMyDashboardService = async (userId: string) => {
    const now = new Date();
    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);

    const monthStart = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
    const monthEnd = endOfDay(now);

    const staffRecord = await prisma.salonStaff.findFirst({
        where: { userId },
        include: {
            user: { select: { id: true, firstName: true, lastName: true } },
            salon: true,
            staffProfile: { include: { commissionConfig: true } },
        }
    });

    if (!staffRecord) throw { status: 404, message: "Staff record not found for this user" };

    const staffId = staffRecord.id;

    // 1. Today's completed bookings & revenue
    const [todayCompletedPayments, todayServicesCount] = await Promise.all([
        prisma.payment.aggregate({
            where: {
                status: "COMPLETED",
                booking: { staffId, bookingDate: { gte: todayStart, lte: todayEnd } }
            },
            _sum: { amount: true }
        }),
        prisma.bookingService.count({
            where: {
                booking: {
                    staffId,
                    bookingDate: { gte: todayStart, lte: todayEnd },
                    status: "DONE"
                }
            }
        })
    ]);

    // 2. Month's completed bookings & revenue
    const [monthServicesCount, monthRevenueResult, monthlyCommissions, monthlyPayouts] = await Promise.all([
        prisma.bookingService.count({
            where: {
                booking: {
                    staffId,
                    bookingDate: { gte: monthStart, lte: monthEnd },
                    status: "DONE"
                }
            }
        }),
        prisma.payment.aggregate({
            where: {
                status: "COMPLETED",
                booking: { staffId, bookingDate: { gte: monthStart, lte: monthEnd } }
            },
            _sum: { amount: true }
        }),
        staffRecord.staffProfileId ? prisma.staffCommissionTransaction.aggregate({
            where: { staffProfileId: staffRecord.staffProfileId, transactionDate: { gte: monthStart, lte: monthEnd } },
            _sum: { commissionAmount: true },
        }) : Promise.resolve({ _sum: { commissionAmount: null } }),
        staffRecord.staffProfileId ? prisma.staffCommissionTransaction.groupBy({
            by: ["payoutStatus"],
            where: { staffProfileId: staffRecord.staffProfileId, transactionDate: { gte: monthStart, lte: monthEnd } },
            _sum: { commissionAmount: true },
        }) : Promise.resolve([]),
    ]);

    // 3. Upcoming bookings for today
    const upcomingToday = await prisma.booking.findMany({
        where: {
            staffId,
            bookingDate: { gte: now },
            status: { in: ["CONFIRMED", "CHECKED_IN", "IN_PROGRESS", "PENDING"] }
        },
        include: {
            customer: { select: { firstName: true, lastName: true, phone: true } },
            services: {
                include: {
                    service: { select: { baseDuration: true } },
                    combo: { select: { duration: true } },
                },
            }
        },
        orderBy: { bookingDate: "asc" },
        take: 5
    });

    // 4. In-progress bookings for today
    const inProgressToday = await prisma.booking.findMany({
        where: {
            staffId,
            status: "IN_PROGRESS",
            bookingDate: { gte: todayStart, lte: todayEnd }
        },
        include: {
            customer: { select: { firstName: true, lastName: true, phone: true } },
            services: {
                include: {
                    service: { select: { baseDuration: true } },
                    combo: { select: { duration: true } },
                },
            }
        }
    });

    // 5. Today's attendance
    const todayDateOnly = new Date(now.toISOString().split("T")[0]);
    const todayAttendance = await prisma.attendance.findFirst({
        where: {
            staffId,
            date: todayDateOnly
        }
    });

    const todayEarnings = Number(todayCompletedPayments._sum.amount ?? 0);
    const todayServices = todayServicesCount;
    const monthlyRevenue = Number(monthRevenueResult._sum.amount ?? 0);
    const monthlyServices = monthServicesCount;
    const commissionRate = Number(staffRecord.staffProfile?.commissionConfig?.defaultCommissionPercent ?? 0) / 100;
    const monthlyCommission = Number(monthlyCommissions._sum.commissionAmount ?? 0);
    const paidCommission = monthlyPayouts.find(({ payoutStatus }) => payoutStatus === "PAID")?._sum.commissionAmount ?? 0;
    const pendingCommission = monthlyPayouts
        .filter(({ payoutStatus }) => payoutStatus === "PENDING" || payoutStatus === "PROCESSING")
        .reduce((sum, item) => sum + Number(item._sum.commissionAmount ?? 0), 0);

    return {
        greeting: `👋 Hi ${staffRecord.user.firstName}!`,
        staff: {
            id: staffRecord.id,
            userId: staffRecord.userId,
            name: `${staffRecord.user.firstName} ${staffRecord.user.lastName || ''}`.trim(),
            designation: staffRecord.staffProfile?.designation ?? staffRecord.role,
            salonName: staffRecord.salon.name
        },
        badge: {
            isTopPerformer: false,
            title: null,
            rank: null,
            totalStaff: null
        },
        todaySummary: {
            services: todayServices,
            earnings: todayEarnings,
            targetServices: null,
            targetEarnings: null,
            completionRate: null
        },
        monthlyCommission: {
            period: now.toLocaleString("en", { month: "long", year: "numeric" }),
            services: monthlyServices,
            revenue: monthlyRevenue,
            commissionRate: commissionRate ? `${commissionRate * 100}%` : null,
            commissionRateValue: commissionRate,
            commissionAmount: monthlyCommission,
            paidAmount: Number(paidCommission),
            pendingAmount: pendingCommission,
            nextPayoutDate: null,
            status: pendingCommission > 0 ? "PENDING" : "CURRENT"
        },
        todayAttendance: {
            status: todayAttendance?.status ?? null,
            checkIn: null,
            expectedCheckOut: null,
            markedAt: todayAttendance?.createdAt
        },
        inProgressServices: inProgressToday.map(b => ({
            id: b.id,
            ...getBookingAppointmentTimeFields(b),
            customerName: `${b.customer.firstName} ${b.customer.lastName || ''}`.trim(),
            serviceName: b.services.map(s => s.name).join(", "),
            amount: b.finalAmount,
            status: b.status
        })),
        upcomingAppointments: upcomingToday.map(b => ({
            id: b.id,
            ...getBookingAppointmentTimeFields(b),
            customerName: `${b.customer.firstName} ${b.customer.lastName || ''}`.trim(),
            serviceName: b.services.map(s => s.name).join(", "),
            amount: b.finalAmount,
            time: b.bookingDate,
            status: b.status
        }))
    };
};

export const getMyAppointmentsService = async (userId: string, query: any = {}) => {
    const staffRecords = await prisma.salonStaff.findMany({
        where: { userId, isActive: true },
        select: { id: true },
    });
    const staffIds = staffRecords.map(({ id }) => id);
    if (!staffIds.length) throw { status: 404, message: "Staff record not found" };

    const { status, range, date } = query;
    const now = new Date();

    const where: any = { staffId: { in: staffIds } };

    if (status) {
        if (!Object.values(BookingStatus).includes(status)) {
            throw { status: 400, code: "INVALID_BOOKING_STATUS", message: "A valid appointment status is required." };
        }
        where.status = status;
    }

    if (date) {
        const d = new Date(date);
        if (Number.isNaN(d.getTime())) {
            throw { status: 400, code: "INVALID_DATE", message: "A valid appointment date is required." };
        }
        where.bookingDate = { gte: startOfDay(d), lte: endOfDay(d) };
    } else if (range === 'today') {
        where.bookingDate = { gte: startOfDay(now), lte: endOfDay(now) };
    } else if (range === 'tomorrow') {
        const tomorrow = new Date(now);
        tomorrow.setDate(now.getDate() + 1);
        where.bookingDate = { gte: startOfDay(tomorrow), lte: endOfDay(tomorrow) };
    } else if (range === 'upcoming') {
        where.bookingDate = { gte: now };
        where.status = { in: ['CONFIRMED', 'PENDING', 'CHECKED_IN', 'IN_PROGRESS'] };
    } else if (range === 'completed') {
        where.status = 'DONE';
    }

    const bookings = await prisma.booking.findMany({
        where,
        include: {
            customer: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
            services: {
                include: {
                    service: { select: { baseDuration: true } },
                    combo: { select: { duration: true } },
                },
            },
            payments: true
        },
        orderBy: { bookingDate: 'desc' }
    });

    return bookings.map(b => ({
        id: b.id,
        ...getBookingAppointmentTimeFields(b),
        bookingDate: b.bookingDate,
        status: b.status,
        medium: b.medium,
        totalAmount: b.totalAmount,
        discountAmount: b.discountAmount,
        finalAmount: b.finalAmount,
        totalPaid: b.totalPaid,
        customer: b.customer,
        services: b.services.map(s => ({ id: s.id, name: s.name, price: s.price })),
        paymentStatus: b.payments[0]?.status || (b.totalPaid >= b.finalAmount ? 'COMPLETED' : 'PENDING'),
        paymentMethod: b.payments[0]?.method || 'UPI',
        notes: b.notes
    }));
};

const maskAppointmentPhone = (phone?: string | null) => {
    const value = phone?.trim();
    if (!value) return null;
    return value.length < 7
        ? "******"
        : `${value.slice(0, 3)}${"*".repeat(Math.max(4, value.length - 7))}${value.slice(-4)}`;
};

export const getMyAppointmentDetailsService = async (userId: string, bookingId: string) => {
    const staffRecords = await prisma.salonStaff.findMany({
        where: { userId, isActive: true },
        select: { id: true },
    });
    const staffIds = staffRecords.map(({ id }) => id);
    if (!staffIds.length) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };

    const booking = await prisma.booking.findFirst({
        where: { id: bookingId, staffId: { in: staffIds } },
        include: {
            customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
            services: {
                include: {
                    service: { select: { baseDuration: true } },
                    combo: { select: { duration: true } },
                    staffCommissionTransaction: { select: { commissionAmount: true, payoutStatus: true } },
                },
            },
            payments: {
                select: { method: true, createdAt: true },
                orderBy: { createdAt: "desc" },
            },
        },
    });
    if (!booking || !staffIds.includes(booking.staffId ?? "")) {
        throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    }

    const completedVisits = await prisma.booking.count({
        where: { customerId: booking.customer.id, status: BookingStatus.DONE },
    });
    const timeFields = getBookingAppointmentTimeFields(booking);
    const start = getLocalDateTimeParts(timeFields.startTime, customerDiscoveryConfig.timeZone);
    const end = getLocalDateTimeParts(timeFields.endTime, customerDiscoveryConfig.timeZone);
    const myCommission = booking.services.reduce((total, service) => total
        + (service.staffCommissionTransaction?.payoutStatus === "REVERSED"
            ? 0
            : Number(service.staffCommissionTransaction?.commissionAmount ?? 0)), 0);

    return {
        id: booking.id,
        customer: {
            name: `${booking.customer.firstName} ${booking.customer.lastName ?? ""}`.trim(),
            phoneMasked: maskAppointmentPhone(booking.customer.phone),
            completedVisits,
        },
        services: booking.services.map((service) => ({
            id: service.id,
            name: service.name,
            price: service.price,
            quantity: service.quantity,
        })),
        date: timeFields.appointmentLocalDate,
        start: start.time,
        end: end.time,
        durationMinutes: timeFields.durationMinutes,
        amount: booking.finalAmount,
        myCommission,
        paymentMethod: booking.payments[0]?.method ?? null,
        source: booking.bookingSource ?? booking.medium,
        status: booking.status,
        actions: {
            canStart: booking.status === BookingStatus.CHECKED_IN,
            canComplete: booking.status === BookingStatus.IN_PROGRESS || booking.status === BookingStatus.CHECKED_IN,
        },
    };
};

export const getMyEarningsService = async (userId: string) => {
    const staffRecord = await prisma.salonStaff.findFirst({
        where: { userId, isActive: true },
        include: { staffProfile: { include: { commissionConfig: true } } },
        orderBy: { createdAt: "asc" },
    });
    if (!staffRecord) throw { status: 404, message: "Staff record not found" };

    const now = new Date();
    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);
    const yesterdayStart = startOfDay(subDays(now, 1));
    const yesterdayEnd = endOfDay(subDays(now, 1));
    const weekStart = startOfDay(subDays(now, 7));
    const prevWeekStart = startOfDay(subDays(now, 14));
    const prevWeekEnd = endOfDay(subDays(now, 7));
    const monthStart = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
    const staffProfileId = staffRecord.staffProfileId ?? staffRecord.staffProfile?.id;
    if (!staffProfileId) throw { status: 404, code: "STAFF_PROFILE_NOT_FOUND", message: "Staff profile not found." };
    const aggregatePeriod = (start: Date, end: Date) => prisma.staffCommissionTransaction.aggregate({
        where: { staffProfileId, transactionDate: { gte: start, lte: end } },
        _count: { _all: true },
        _sum: { transactionAmount: true, commissionAmount: true },
    });
    const [today, yesterday, thisWeek, previousWeek, thisMonth, recentTransactions] = await Promise.all([
        aggregatePeriod(todayStart, todayEnd),
        aggregatePeriod(yesterdayStart, yesterdayEnd),
        aggregatePeriod(weekStart, todayEnd),
        aggregatePeriod(prevWeekStart, prevWeekEnd),
        aggregatePeriod(monthStart, todayEnd),
        prisma.staffCommissionTransaction.findMany({
            where: { staffProfileId },
            include: {
                booking: {
                    select: {
                        id: true,
                        bookingDate: true,
                        status: true,
                        customer: { select: { firstName: true, lastName: true } },
                        payments: { select: { status: true, method: true } },
                    },
                },
                service: { select: { name: true } },
            },
            orderBy: { transactionDate: "desc" },
            take: 50,
        }),
    ]);
    const commissionRate = Number(staffRecord.staffProfile?.commissionConfig?.defaultCommissionPercent ?? 0) / 100;
    const period = (result: typeof today) => ({
        services: result._count._all,
        grossAmount: Number(result._sum.transactionAmount ?? 0),
        commission: Number(result._sum.commissionAmount ?? 0),
    });

    return {
        currency: "INR",
        commissionRate: commissionRate ? `${commissionRate * 100}%` : null,
        commissionRateNumber: commissionRate,
        periods: {
            today: period(today),
            yesterday: period(yesterday),
            thisWeek: period(thisWeek),
            previousWeek: period(previousWeek),
            thisMonth: period(thisMonth),
        },
        recentEarnings: recentTransactions.map((transaction) => ({
            id: transaction.id,
            bookingId: transaction.bookingId,
            date: transaction.transactionDate,
            customerName: `${transaction.booking.customer.firstName} ${transaction.booking.customer.lastName || ""}`.trim(),
            serviceName: transaction.service?.name ?? "Service",
            grossAmount: Number(transaction.transactionAmount),
            discount: 0,
            netAmount: Number(transaction.transactionAmount),
            commissionRate: transaction.commissionType === "PERCENTAGE" ? `${transaction.commissionRate}%` : null,
            commissionAmount: Number(transaction.commissionAmount),
            paymentStatus: transaction.booking.payments[0]?.status ?? "COMPLETED",
            paymentMethod: transaction.booking.payments[0]?.method ?? null,
            approvalStatus: transaction.approvalStatus,
            payoutStatus: transaction.payoutStatus,
        }))
    };
};

export const getMyCommissionsService = async (userId: string) => {
    const staffRecord = await prisma.salonStaff.findFirst({
        where: { userId, isActive: true },
        include: { staffProfile: true },
        orderBy: { createdAt: "asc" },
    });
    if (!staffRecord) throw { status: 404, message: "Staff record not found" };
    const staffProfileId = staffRecord.staffProfileId ?? staffRecord.staffProfile?.id;
    if (!staffProfileId) throw { status: 404, code: "STAFF_PROFILE_NOT_FOUND", message: "Staff profile not found." };
    const now = new Date();
    const monthStart = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
    const [currentMonth, payoutGroups, transactions] = await Promise.all([
        prisma.staffCommissionTransaction.aggregate({
            where: { staffProfileId, transactionDate: { gte: monthStart, lte: now } },
            _sum: { transactionAmount: true, commissionAmount: true },
        }),
        prisma.staffCommissionTransaction.groupBy({
            by: ["payoutStatus"],
            where: { staffProfileId, transactionDate: { gte: monthStart, lte: now } },
            _sum: { commissionAmount: true },
        }),
        prisma.staffCommissionTransaction.findMany({
            where: { staffProfileId },
            include: {
                booking: { select: { id: true, bookingDate: true } },
                service: { select: { name: true } },
            },
            orderBy: { transactionDate: "desc" },
            take: 100,
        }),
    ]);
    const paidCommission = Number(payoutGroups.find(({ payoutStatus }) => payoutStatus === "PAID")?._sum.commissionAmount ?? 0);
    const pendingCommission = payoutGroups
        .filter(({ payoutStatus }) => payoutStatus === "PENDING" || payoutStatus === "PROCESSING")
        .reduce((sum, item) => sum + Number(item._sum.commissionAmount ?? 0), 0);
    return {
        summary: {
            currentMonth: now.toLocaleString("en", { month: "long", year: "numeric" }),
            totalRevenue: Number(currentMonth._sum.transactionAmount ?? 0),
            commissionAmount: Number(currentMonth._sum.commissionAmount ?? 0),
            paidCommission,
            pendingCommission,
            nextPayoutDate: null,
        },
        payoutHistory: transactions.map((transaction) => ({
            id: transaction.id,
            bookingId: transaction.bookingId,
            service: transaction.service?.name ?? "Service",
            paymentDate: transaction.transactionDate,
            amount: Number(transaction.commissionAmount),
            status: transaction.payoutStatus,
            approvalStatus: transaction.approvalStatus,
        })),
    };
};

export const getMyScheduleService = async (userId: string) => {
    const staffRecords = await prisma.salonStaff.findMany({
        where: { userId, isActive: true },
        include: { staffProfile: { include: { workingSchedule: true } } },
        orderBy: { createdAt: "asc" },
    });
    if (!staffRecords.length) throw { status: 404, message: "Staff record not found" };
    const staffIds = staffRecords.map(({ id }) => id);
    const schedule = staffRecords.find((record) => record.staffProfile?.workingSchedule)?.staffProfile?.workingSchedule;
    const bookings = await prisma.booking.findMany({
        where: {
            staffId: { in: staffIds },
            bookingDate: { gte: startOfDay(new Date()), lte: endOfDay(new Date()) },
        },
        include: {
            customer: { select: { firstName: true, lastName: true } },
            services: true,
        },
        orderBy: { bookingDate: "asc" },
    });
    const days = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
    const workingDays = schedule?.workingDays ?? [];
    const weeklyOffDays = schedule?.weeklyOffDays ?? [];
    return {
        workingHours: Object.fromEntries(days.map((day) => [
            day.toLowerCase(),
            weeklyOffDays.includes(day) || !workingDays.includes(day)
                ? "OFF"
                : schedule?.shiftStartTime && schedule?.shiftEndTime
                    ? `${schedule.shiftStartTime} - ${schedule.shiftEndTime}`
                    : null,
        ])),
        breakTime: schedule?.breakStartTime && schedule?.breakEndTime
            ? `${schedule.breakStartTime} - ${schedule.breakEndTime}`
            : null,
        slotsToday: bookings.map((booking) => ({
            id: booking.id,
            time: booking.bookingDate,
            status: booking.status,
            service: booking.services.map((service) => service.name).join(", "),
            customer: `${booking.customer.firstName} ${booking.customer.lastName || ""}`.trim(),
            price: booking.finalAmount,
        })),
    };
};

export const getMyReviewsService = async (userId: string) => {
    const memberships = await prisma.salonStaff.findMany({ where: { userId }, select: { id: true } });
    const staffIds = memberships.map(({ id }) => id);
    if (!staffIds.length) throw { status: 404, message: "Staff record not found" };
    const [reviews, groupedRatings, summary] = await Promise.all([
        prisma.review.findMany({
            where: { staffId: { in: staffIds }, status: { in: ["APPROVED", "PUBLISHED"] }, visibility: "PUBLIC" },
            include: {
                customer: { select: { firstName: true, lastName: true } },
                booking: { include: { services: { select: { name: true } } } },
            },
            orderBy: { createdAt: "desc" },
            take: 100,
        }),
        prisma.review.groupBy({
            by: ["rating"],
            where: { staffId: { in: staffIds }, status: { in: ["APPROVED", "PUBLISHED"] }, visibility: "PUBLIC" },
            _count: { _all: true },
        }),
        prisma.review.aggregate({
            where: { staffId: { in: staffIds }, status: { in: ["APPROVED", "PUBLISHED"] }, visibility: "PUBLIC" },
            _count: { _all: true },
            _avg: { rating: true },
        }),
    ]);
    const ratingDistribution = Object.fromEntries([1, 2, 3, 4, 5].map((rating) => [
        String(rating),
        groupedRatings.find((item) => item.rating === rating)?._count._all ?? 0,
    ]));
    return {
        summary: {
            averageRating: Number(summary._avg.rating ?? 0),
            totalReviews: summary._count._all,
            ratingDistribution,
        },
        reviews: reviews.map((review) => ({
            id: review.id,
            customerName: `${review.customer.firstName} ${review.customer.lastName || ""}`.trim(),
            rating: review.rating,
            service: review.booking.services.map((service) => service.name).join(", "),
            comment: review.comment,
            date: review.createdAt,
        })),
    };
};

const cleanCaption = (value?: string | null) => value ? value.replace(/<[^>]*>/g, "").trim() : null;

const storyMediaRoot = path.join(process.cwd(), "public", "uploads", "stories");
const storyMediaTypes = new Map([
    ["image/jpeg", { type: "IMAGE" as const, extension: ".jpg", directory: "images" }],
    ["image/png", { type: "IMAGE" as const, extension: ".png", directory: "images" }],
    ["image/webp", { type: "IMAGE" as const, extension: ".webp", directory: "images" }],
    ["video/mp4", { type: "VIDEO" as const, extension: ".mp4", directory: "videos" }],
    ["video/quicktime", { type: "VIDEO" as const, extension: ".mov", directory: "videos" }],
    ["video/webm", { type: "VIDEO" as const, extension: ".webm", directory: "videos" }],
]);

type StoryUpload = Express.Multer.File;

const validateStoryUpload = (file: StoryUpload) => {
    const mediaType = storyMediaTypes.get(file.mimetype);
    if (!mediaType) throw { status: 400, message: "Invalid story media type" };
    const extension = path.extname(file.originalname).toLowerCase();
    const validExtensions = mediaType.type === "IMAGE"
        ? new Set([".jpg", ".jpeg", ".png", ".webp"])
        : new Set([".mp4", ".mov", ".webm"]);
    if (!validExtensions.has(extension)) throw { status: 400, message: "Story media extension does not match its MIME type" };
    const maxSize = mediaType.type === "IMAGE" ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
    if (file.size > maxSize) throw { status: 413, message: "Story media exceeds the allowed file size" };
    return mediaType;
};

const storeStoryUpload = async (file: StoryUpload) => {
    const mediaType = validateStoryUpload(file);
    const fileName = `${randomUUID()}${mediaType.extension}`;
    const directory = path.join(storyMediaRoot, mediaType.directory);
    const filePath = path.join(directory, fileName);
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(filePath, file.buffer);
    return {
        filePath,
        media: {
            type: mediaType.type,
            url: `/public/uploads/stories/${mediaType.directory}/${fileName}`,
            thumbnailUrl: null,
            fileName,
            mimeType: file.mimetype,
            fileSize: file.size,
            sortOrder: 0,
        },
    };
};

const getStaffRecordByUserId = async (userId: string) => {
    const staffRecord = await prisma.salonStaff.findFirst({
        where: { userId },
        include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
            salon: { select: { id: true, name: true, parentId: true, ownerId: true, parent: { select: { id: true, ownerId: true } } } }
        }
    });

    if (!staffRecord) {
        throw { status: 404, message: "Staff record not found" };
    }

    return staffRecord;
};

const staffFeedLocation = (staffRecord: Awaited<ReturnType<typeof getStaffRecordByUserId>>) => ({
    salonId: staffRecord.salon.parentId ?? staffRecord.salon.id,
    branchId: staffRecord.salon.parentId ? staffRecord.salon.id : null,
    vendorId: staffRecord.salon.parent?.ownerId ?? staffRecord.salon.ownerId,
});

const normalizeMediaPayload = async (media?: any[], mediaIds?: string[] | string) => {
    const normalizedMediaIds = Array.isArray(mediaIds)
        ? mediaIds
        : mediaIds
            ? [mediaIds]
            : [];

    const providedMedia = Array.isArray(media) ? media : [];

    if (normalizedMediaIds.length === 0 && providedMedia.length === 0) {
        throw { status: 400, message: "At least one media item is required" };
    }

    if (normalizedMediaIds.length > 0) {
        const uniqueMediaIds = [...new Set(normalizedMediaIds.filter(Boolean))];
        const existingMedia = await prisma.feedMedia.findMany({
            where: { id: { in: uniqueMediaIds } },
            orderBy: { sortOrder: "asc" }
        });

        if (existingMedia.length !== uniqueMediaIds.length) {
            throw { status: 400, message: "One or more media items were not found" };
        }

        const duplicates = existingMedia.filter((item) => item.postId || item.storyId);
        if (duplicates.length > 0) {
            throw { status: 400, message: "One or more media items are already attached to another post or story" };
        }

        return existingMedia.map((item) => ({
            id: item.id,
            type: item.type,
            url: item.url,
            thumbnailUrl: item.thumbnailUrl ?? undefined,
            fileName: item.fileName ?? undefined,
            mimeType: item.mimeType ?? undefined,
            fileSize: item.fileSize ?? undefined,
            width: item.width ?? undefined,
            height: item.height ?? undefined,
            durationSeconds: item.durationSeconds ?? undefined,
            sortOrder: item.sortOrder,
        }));
    }

    return providedMedia.map((item, index) => ({
        id: item.id ?? null,
        type: item.type,
        url: item.url,
        thumbnailUrl: item.thumbnailUrl ?? undefined,
        fileName: item.fileName ?? undefined,
        mimeType: item.mimeType ?? undefined,
        fileSize: item.fileSize ?? undefined,
        width: item.width ?? undefined,
        height: item.height ?? undefined,
        durationSeconds: item.durationSeconds ?? undefined,
        sortOrder: item.sortOrder ?? index,
    }));
};

const serializePost = (post: any, staffRecord: any) => ({
    id: post.id,
    staffId: staffRecord.id,
    staffName: `${staffRecord.user.firstName} ${staffRecord.user.lastName || ""}`.trim(),
    salonId: post.salonId,
    caption: post.caption,
    media: post.media.map((item: any) => ({
        id: item.id,
        type: item.type,
        url: item.url,
        thumbnailUrl: item.thumbnailUrl,
        fileName: item.fileName,
        mimeType: item.mimeType,
        width: item.width,
        height: item.height,
        durationSeconds: item.durationSeconds,
    })),
    mediaType: post.media.some((item: any) => item.type === "VIDEO") ? "video" : "image",
    thumbnail: post.media[0]?.thumbnailUrl || post.media[0]?.url || null,
    mediaUrl: post.media[0]?.url || null,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    status: post.status,
    isArchived: post.status === "ARCHIVED",
    visibility: post.visibility,
    likesCount: post._count?.likes ?? 0,
    commentsCount: post._count?.comments ?? 0,
    viewsCount: post._count?.views ?? 0,
    sharesCount: post._count?.shares ?? 0,
});

const serializeStory = (story: any, staffRecord: any) => ({
    id: story.id,
    staffId: staffRecord.id,
    staffName: `${staffRecord.user.firstName} ${staffRecord.user.lastName || ""}`.trim(),
    salonId: story.salonId,
    mediaType: story.media[0]?.type === "VIDEO" ? "video" : "image",
    mediaUrl: story.media[0]?.url || null,
    thumbnailUrl: story.media[0]?.thumbnailUrl || (story.media[0]?.type === "IMAGE" ? story.media[0]?.url : null),
    caption: story.caption,
    createdAt: story.createdAt,
    updatedAt: story.updatedAt,
    expiresAt: story.expiresAt,
    status: story.status,
    isExpired: new Date(story.expiresAt) <= new Date(),
});

export const getMyPostsService = async (userId: string, query: any = {}) => {
    const staffRecord = await getStaffRecordByUserId(userId);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const type = String(query.type || "").toLowerCase();

    const where: any = {
        staffId: staffRecord.id,
        ...(type === "image" ? { media: { some: { type: "IMAGE" } } } : {}),
        ...(type === "video" ? { media: { some: { type: "VIDEO" } } } : {}),
    };

    const [items, total] = await Promise.all([
        prisma.feedPost.findMany({
            where,
            include: {
                media: true,
                _count: { select: { likes: true, comments: true, views: true, shares: true } },
            },
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.feedPost.count({ where }),
    ]);

    return {
        posts: items.map((post) => serializePost(post, staffRecord)),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

export const createMyPostService = async (userId: string, payload: any) => {
    const staffRecord = await getStaffRecordByUserId(userId);
    const location = staffFeedLocation(staffRecord);
    const mediaItems = await normalizeMediaPayload(payload.media, payload.mediaIds || payload.mediaId);

    const post = await prisma.feedPost.create({
        data: {
            vendorId: location.vendorId,
            staffId: staffRecord.id,
            salonId: location.salonId,
            branchId: location.branchId,
            caption: cleanCaption(payload.caption),
            visibility: payload.visibility || "PUBLIC",
            status: payload.status || "PUBLISHED",
            publishedAt: payload.status === "DRAFT" || payload.status === "ARCHIVED" ? null : new Date(),
            createdBy: userId,
        },
        include: { media: true }
    });

    if (mediaItems.length > 0) {
        await prisma.feedMedia.updateMany({
            where: { id: { in: mediaItems.map((item) => item.id).filter(Boolean) } },
            data: { postId: post.id, storyId: null },
        });
    }

    const created = await prisma.feedPost.findUnique({
        where: { id: post.id },
        include: {
            media: true,
            _count: { select: { likes: true, comments: true, views: true, shares: true } },
        }
    });

    return serializePost(created!, staffRecord);
};

export const updateMyPostService = async (userId: string, postId: string, payload: any) => {
    const staffRecord = await getStaffRecordByUserId(userId);
    const existingPost = await prisma.feedPost.findUnique({
        where: { id: postId },
        select: { id: true, staffId: true, media: true }
    });

    if (!existingPost) {
        throw { status: 404, message: "Feed post not found" };
    }

    if (existingPost.staffId !== staffRecord.id) {
        throw { status: 403, message: "You can only update your own posts" };
    }

    const mediaItems = payload.mediaIds || payload.mediaId || payload.media
        ? await normalizeMediaPayload(payload.media, payload.mediaIds || payload.mediaId)
        : null;

    if (mediaItems && mediaItems.length > 0) {
        const currentMediaIds = existingPost.media.map((item) => item.id);
        if (currentMediaIds.length > 0) {
            await prisma.feedMedia.updateMany({
                where: { id: { in: currentMediaIds } },
                data: { postId: null }
            });
        }

        await prisma.feedMedia.updateMany({
            where: { id: { in: mediaItems.map((item) => item.id).filter(Boolean) } },
            data: { postId: existingPost.id, storyId: null }
        });
    }

    const updatedPost = await prisma.feedPost.update({
        where: { id: postId },
        data: {
            ...(payload.caption !== undefined ? { caption: cleanCaption(payload.caption) } : {}),
            ...(payload.visibility ? { visibility: payload.visibility } : {}),
            ...(payload.status ? { status: payload.status } : {}),
            ...(payload.status === "PUBLISHED" ? { publishedAt: new Date() } : {}),
        },
        include: {
            media: true,
            _count: { select: { likes: true, comments: true, views: true, shares: true } },
        }
    });

    return serializePost(updatedPost, staffRecord);
};

export const deleteMyPostService = async (userId: string, postId: string) => {
    const staffRecord = await getStaffRecordByUserId(userId);
    const existingPost = await prisma.feedPost.findUnique({
        where: { id: postId },
        select: { id: true, staffId: true }
    });

    if (!existingPost) {
        throw { status: 404, message: "Feed post not found" };
    }

    if (existingPost.staffId !== staffRecord.id) {
        throw { status: 403, message: "You can only delete your own posts" };
    }

    return prisma.feedPost.update({
        where: { id: postId },
        data: {
            status: "DELETED",
            deletedAt: new Date(),
            deletedBy: userId,
        },
    });
};

export const archiveMyPostService = async (userId: string, postId: string) => {
    const staffRecord = await getStaffRecordByUserId(userId);
    const existingPost = await prisma.feedPost.findUnique({
        where: { id: postId },
        select: { id: true, staffId: true }
    });

    if (!existingPost) {
        throw { status: 404, message: "Feed post not found" };
    }

    if (existingPost.staffId !== staffRecord.id) {
        throw { status: 403, message: "You can only archive your own posts" };
    }

    return prisma.feedPost.update({
        where: { id: postId },
        data: { status: "ARCHIVED" },
    });
};

export const getMyStoriesService = async (userId: string, query: any = {}) => {
    const staffRecord = await getStaffRecordByUserId(userId);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));

    const where: any = {
        staffId: staffRecord.id,
        status: "PUBLISHED",
        expiresAt: { gt: new Date() },
    };

    const [items, total] = await Promise.all([
        prisma.feedStory.findMany({
            where,
            include: { media: true },
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.feedStory.count({ where }),
    ]);

    return {
        stories: items.map((story) => serializeStory(story, staffRecord)),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

export const createMyStoryService = async (userId: string, payload: any, upload?: StoryUpload) => {
    const staffRecord = await getStaffRecordByUserId(userId);
    const location = staffFeedLocation(staffRecord);
    const storedUpload = upload ? await storeStoryUpload(upload) : null;
    try {
        const mediaItems: any[] = storedUpload
            ? [storedUpload.media]
            : await normalizeMediaPayload(payload.media, payload.mediaIds || payload.mediaId);
        const now = new Date();
        const created = await prisma.$transaction(async (tx) => {
            const story = await tx.feedStory.create({
                data: {
                    vendorId: location.vendorId,
                    staffId: staffRecord.id,
                    salonId: location.salonId,
                    branchId: location.branchId,
                    caption: cleanCaption(payload.caption),
                    status: "PUBLISHED",
                    publishedAt: now,
                    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
                    createdBy: userId,
                    ...(storedUpload ? { media: { create: mediaItems } } : {}),
                },
                include: { media: true },
            });
            if (!storedUpload) {
                const result = await tx.feedMedia.updateMany({
                    where: { id: { in: mediaItems.map((item) => item.id).filter(Boolean) }, storyId: null, postId: null },
                    data: { storyId: story.id, postId: null },
                });
                if (result.count !== mediaItems.length) throw { status: 400, message: "One or more media items are already attached to another post or story" };
            }
            return tx.feedStory.findUniqueOrThrow({ where: { id: story.id }, include: { media: true } });
        });
        return serializeStory(created, staffRecord);
    } catch (error) {
        if (storedUpload) await fs.rm(storedUpload.filePath, { force: true }).catch(() => undefined);
        throw error;
    }
};

export const updateMyStoryService = async (userId: string, storyId: string, payload: any, upload?: StoryUpload) => {
    const staffRecord = await getStaffRecordByUserId(userId);
    const existingStory = await prisma.feedStory.findUnique({
        where: { id: storyId },
        select: { id: true, staffId: true, media: true }
    });

    if (!existingStory) {
        throw { status: 404, message: "Feed story not found" };
    }

    if (existingStory.staffId !== staffRecord.id) {
        throw { status: 403, message: "You can only update your own stories" };
    }

    const storedUpload = upload ? await storeStoryUpload(upload) : null;
    try {
        const mediaItems: any[] | null = storedUpload
            ? [storedUpload.media]
            : (payload.mediaIds || payload.mediaId || payload.media
                ? await normalizeMediaPayload(payload.media, payload.mediaIds || payload.mediaId)
                : null);
        const updatedStory = await prisma.$transaction(async (tx) => {
            if (mediaItems && mediaItems.length > 0) {
                await tx.feedMedia.deleteMany({ where: { storyId: existingStory.id } });
                if (storedUpload) {
                    await tx.feedMedia.create({ data: { ...mediaItems[0], storyId: existingStory.id } });
                } else {
                    const result = await tx.feedMedia.updateMany({
                        where: { id: { in: mediaItems.map((item) => item.id).filter(Boolean) }, storyId: null, postId: null },
                        data: { storyId: existingStory.id, postId: null },
                    });
                    if (result.count !== mediaItems.length) throw { status: 400, message: "One or more media items are already attached to another post or story" };
                }
            }
            return tx.feedStory.update({
                where: { id: storyId },
                data: {
                    ...(payload.caption !== undefined ? { caption: cleanCaption(payload.caption) } : {}),
                    ...(payload.status ? { status: payload.status } : {}),
                },
                include: { media: true },
            });
        });
        return serializeStory(updatedStory, staffRecord);
    } catch (error) {
        if (storedUpload) await fs.rm(storedUpload.filePath, { force: true }).catch(() => undefined);
        throw error;
    }
};

export const deleteMyStoryService = async (userId: string, storyId: string) => {
    const staffRecord = await getStaffRecordByUserId(userId);
    const existingStory = await prisma.feedStory.findUnique({
        where: { id: storyId },
        select: { id: true, staffId: true }
    });

    if (!existingStory) {
        throw { status: 404, message: "Feed story not found" };
    }

    if (existingStory.staffId !== staffRecord.id) {
        throw { status: 403, message: "You can only delete your own stories" };
    }

    return prisma.feedStory.update({
        where: { id: storyId },
        data: {
            status: "DELETED",
            deletedAt: new Date(),
            deletedBy: userId,
        },
    });
};

export const getMyPortfolioPostsService = async (userId: string) => {
    return getMyPostsService(userId, { page: 1, limit: 20 });
};


const getRequiredStaffRecord = async (userId: string) => {
    let staffRecords = await prisma.salonStaff.findMany({
        where: { userId, isActive: true },
        orderBy: { id: "asc" },
        include: { user: { select: { firstName: true, lastName: true } }, bankDetails: true },
    });
    if (staffRecords.length === 0) {
        staffRecords = await prisma.salonStaff.findMany({
            where: { userId },
            orderBy: { id: "asc" },
            include: { user: { select: { firstName: true, lastName: true } }, bankDetails: true },
        });
    }
    const staffRecord = staffRecords.find((record) => record.bankDetails) || staffRecords[0];
    if (!staffRecord) throw { status: 404, message: "Staff record not found" };
    return staffRecord;
};

async function saveStaffBankDetails(
    tx: Prisma.TransactionClient,
    staffId: string,
    payload: any,
    fallbackAccountHolderName?: string,
) {
    const current = await tx.staffBankDetails.findUnique({ where: { staffId } });
    if (!current && (!payload.accountHolderName || !payload.bankName || !payload.accountNumber || !payload.ifscCode || !payload.accountType)) {
        throw { status: 400, message: "Account holder, bank, account number, IFSC, and account type are required" };
    }
    const existingAccountNumber = safeDecrypt(current?.encryptedAccountNumber);
    const isMasked = Boolean(payload.accountNumber && /^\*{4,}\d{4}$/.test(payload.accountNumber));
    if (!payload.accountNumber && !existingAccountNumber) throw { status: 400, message: "Account number is required" };
    if (isMasked && !existingAccountNumber) throw { status: 400, message: "A real account number is required" };

    const ifscCode = (payload.ifscCode || current!.ifscCode).trim().toUpperCase();
    const finalAccountNumber = isMasked ? existingAccountNumber! : payload.accountNumber || existingAccountNumber!;
    const accountHolderName = payload.accountHolderName || current?.accountHolderName || fallbackAccountHolderName || "";
    const bankName = payload.bankName || current?.bankName || "Unknown Bank";
    const accountType = payload.accountType || current?.accountType;
    return tx.staffBankDetails.upsert({
        where: { staffId },
        create: {
            staffId,
            accountHolderName,
            bankName,
            encryptedAccountNumber: encrypt(finalAccountNumber),
            ifscCode,
            bankCode: ifscCode.substring(0, 4),
            accountType,
            branchName: payload.branchName ?? null,
            upiId: payload.upiId ?? null,
            upiName: payload.upiName ?? null,
        },
        update: {
            accountHolderName,
            bankName,
            encryptedAccountNumber: isMasked || !payload.accountNumber ? current!.encryptedAccountNumber : encrypt(finalAccountNumber),
            ifscCode,
            bankCode: ifscCode.substring(0, 4),
            accountType,
            branchName: payload.branchName === undefined ? current?.branchName : payload.branchName,
            upiId: payload.upiId === undefined ? current?.upiId : payload.upiId,
            upiName: payload.upiName === undefined ? current?.upiName : payload.upiName,
            upiUri: null,
            qrCode: null,
        },
    });
}

const maskAccountNumber = (accountNumber: string) => {
    if (!accountNumber) return "********0000";
    const digits = accountNumber.replace(/\D/g, "");
    const last4 = digits.length >= 4 ? digits.slice(-4) : (accountNumber.slice(-4) || "0000");
    return `********${last4}`;
};

const safeDecrypt = (ciphertext?: string | null): string | undefined => {
    if (!ciphertext) return undefined;
    return decrypt(ciphertext);
};

const serializeBankDetails = (details: any) => {
    const rawNumber = safeDecrypt(details.encryptedAccountNumber);
    return {
        id: details.id,
        accountHolderName: details.accountHolderName,
        bankName: details.bankName,
        accountNumber: maskAccountNumber(rawNumber || "0000"),
        ifscCode: details.ifscCode,
        bankCode: details.bankCode,
        accountType: details.accountType,
        branchName: details.branchName,
        upiId: details.upiId,
        upiName: details.upiName,
        upiUri: details.upiUri,
        qrCode: details.qrCode,
        isVerified: details.isVerified,
        hasBankDetails: true,
        hasQrCode: Boolean(details.qrCode),
        createdAt: details.createdAt,
        updatedAt: details.updatedAt,
    };
};

export const getMyBankDetailsService = async (userId: string) => {
    const staffRecord = await getRequiredStaffRecord(userId);
    const details = await prisma.staffBankDetails.findUnique({ where: { staffId: staffRecord.id } });
    return details ? serializeBankDetails(details) : null;
};

export const updateMyBankDetailsService = async (userId: string, payload: StaffBankDetailsInput) => {
    const staffRecord = await getRequiredStaffRecord(userId);
    const saved = await prisma.$transaction((tx) =>
        saveStaffBankDetails(tx, staffRecord.id, payload, `${staffRecord.user.firstName} ${staffRecord.user.lastName || ""}`.trim()),
    );
    return serializeBankDetails(saved);
};

export const deleteMyBankDetailsService = async (userId: string) => {
    const staffRecord = await getRequiredStaffRecord(userId);
    await prisma.staffBankDetails.deleteMany({ where: { staffId: staffRecord.id } });
};

export const generateMyBankDetailsQrService = async (userId: string) => {
    const staffRecord = await getRequiredStaffRecord(userId);
    const details = await prisma.staffBankDetails.findUnique({ where: { staffId: staffRecord.id } });
    if (!details?.upiId) throw { status: 400, message: "UPI ID is required to generate QR code" };
    const upiUri = `upi://pay?pa=${encodeURIComponent(details.upiId)}&pn=${encodeURIComponent(details.upiName || details.accountHolderName)}`;
    const qrCode = await QRCode.toDataURL(upiUri);
    await prisma.staffBankDetails.update({ where: { id: details.id }, data: { upiUri, qrCode } });
    return { upiId: details.upiId, upiUri, qrCode };
};

export const getMySupportFaqsService = async () => {
    return [
        {
            id: "FAQ-001",
            question: "How do I receive my commissions?",
            answer: "Your monthly commission is processed automatically on the 1st of every month for completed services in the previous calendar month.",
            category: "PAYMENTS"
        },
        {
            id: "FAQ-002",
            question: "How do I update my schedule?",
            answer: "Use the schedule section in the app or contact your salon manager for changes to your weekly working hours.",
            category: "SCHEDULE"
        },
        {
            id: "FAQ-003",
            question: "Where can I view appointment details?",
            answer: "Open the Appointments tab from the Staff dashboard to view today's, upcoming, and completed appointments.",
            category: "APPOINTMENTS"
        },
        {
            id: "FAQ-004",
            question: "How can I check my earnings?",
            answer: "The Earnings API provides daily, weekly, and monthly summaries along with recent completed services and commission details.",
            category: "EARNINGS"
        }
    ];
};

export const getMySupportTicketsService = async (userId: string) => {
    return prisma.supportTicket.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
    });
};

export const createMySupportTicketService = async (userId: string, payload: any) => {
    const staffRecord = await prisma.salonStaff.findFirst({
        where: { userId, isActive: true },
        select: { salonId: true },
    });
    if (!staffRecord) {
        throw { status: 404, message: "Staff record not found" };
    }
    const ticketNo = `TKT-${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
    return prisma.supportTicket.create({
        data: {
            ticketNo,
            userId,
            salonId: staffRecord.salonId,
            subject: payload?.subject || "General support request",
            category: payload?.category || "GENERAL",
            priority: payload?.priority === "MEDIUM" ? "NORMAL" : payload?.priority || "NORMAL",
            status: "OPEN",
            message: payload?.message || "",
        },
    });
};

export const getMySupportTicketService = async (userId: string, ticketId: string) => {
    const ticket = await prisma.supportTicket.findFirst({
        where: { id: ticketId, userId },
    });
    if (!ticket) throw { status: 404, code: "SUPPORT_TICKET_NOT_FOUND", message: "Support ticket not found." };
    return ticket;
};

export const markMyNotificationReadService = async (userId: string, notificationId: string) => {
    return notificationService.markRead(userId, notificationId);
};

export const markAllMyNotificationsReadService = async (userId: string) => {
    return notificationService.markAllRead(userId);
};

export const getMyNotificationsService = async (userId: string) => {
    const result = await notificationService.list(userId, false, 1, 20);
    return result.data.map((notification) => ({
        id: notification.id,
        title: notification.title,
        message: notification.body,
        time: null,
        timestamp: notification.createdAt,
        type: notification.type,
        isRead: Boolean(notification.readAt),
    }));
};

const getManagedStaffProfile = async (staffId: string, actorId: string, roles: string[] = []) => {
    const isAdmin = roles.includes(APP_CONSTANTS.ROLES.ADMIN) || roles.includes("SUPER_ADMIN");
    if (!isAdmin && !isVendorUser(roles)) {
        throw { status: 403, code: "STAFF_MANAGER_ACCESS_REQUIRED", message: "Only an authorized vendor or administrator can access staff records." };
    }
    const staff = await prisma.salonStaff.findUnique({
        where: { id: staffId },
        include: {
            salon: { select: { id: true, ownerId: true, parent: { select: { ownerId: true } } } },
            staffProfile: true,
        },
    });
    if (!staff || !await hasSalonPermission(staff.salonId, actorId, roles)) {
        throw { status: 404, message: "Staff record not found" };
    }
    const vendorId = staff.salon.parent?.ownerId ?? staff.salon.ownerId;
    const profile = staff.staffProfile ?? await prisma.staffProfile.findUnique({
        where: { vendorId_staffUserId: { vendorId, staffUserId: staff.userId } },
    });
    if (!profile || profile.vendorId !== vendorId) {
        throw { status: 404, code: "STAFF_PROFILE_NOT_FOUND", message: "Staff profile not found." };
    }
    return { staff, profile, vendorId };
};

export const getStaffBankDetailsService = async (staffId: string, actorId: string, roles: string[] = []) => {
    await getManagedStaffProfile(staffId, actorId, roles);
    const details = await prisma.staffBankDetails.findUnique({ where: { staffId } });
    return details ? serializeBankDetails(details) : null;
};

export const saveManagedStaffBankDetailsService = async (
    staffId: string,
    actorId: string,
    roles: string[] = [],
    payload: StaffBankDetailsInput,
) => {
    const { staff } = await getManagedStaffProfile(staffId, actorId, roles);
    const saved = await prisma.$transaction((tx) =>
        saveStaffBankDetails(tx, staff.id, payload),
    );
    return serializeBankDetails(saved);
};

export const getStaffSalaryService = async (staffId: string, actorId: string, roles: string[] = []) => {
    const { profile } = await getManagedStaffProfile(staffId, actorId, roles);
    return prisma.staffSalaryDetails.findUnique({ where: { staffProfileId: profile.id } });
};

export const saveStaffSalaryService = async (staffId: string, actorId: string, roles: string[] = [], payload: any) => {
    const { profile, vendorId } = await getManagedStaffProfile(staffId, actorId, roles);
    await prisma.$transaction((tx) => persistStaffProfileRelations(tx, profile.id, vendorId, { salary: payload }));
    return getStaffSalaryService(staffId, actorId, roles);
};

export const getStaffCommissionService = async (staffId: string, actorId: string, roles: string[] = []) => {
    const { profile } = await getManagedStaffProfile(staffId, actorId, roles);
    return prisma.staffCommissionConfig.findUnique({
        where: { staffProfileId: profile.id },
        include: { rules: true },
    });
};

export const saveStaffCommissionService = async (
    staffId: string,
    actorId: string,
    roles: string[] = [],
    payload: any,
) => {
    const { profile, vendorId } = await getManagedStaffProfile(staffId, actorId, roles);
    await prisma.$transaction((tx) =>
        persistStaffProfileRelations(tx, profile.id, vendorId, { commission: payload }),
    );
    return getStaffCommissionService(staffId, actorId, roles);
};

export const getStaffCommissionHistoryService = async (
    staffId: string,
    actorId: string,
    roles: string[] = [],
    query: any = {},
) => {
    const { profile } = await getManagedStaffProfile(staffId, actorId, roles);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const [items, total] = await Promise.all([
        prisma.staffCommissionTransaction.findMany({
            where: { staffProfileId: profile.id },
            include: {
                booking: { select: { id: true, bookingDate: true, status: true } },
                service: { select: { id: true, name: true } },
            },
            orderBy: { transactionDate: "desc" },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.staffCommissionTransaction.count({ where: { staffProfileId: profile.id } }),
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

export const getStaffCommissionSummaryService = async (actorId: string, roles: string[] = []) => {
    const isAdmin = roles.includes(APP_CONSTANTS.ROLES.ADMIN) || roles.includes("SUPER_ADMIN");
    const where = isAdmin ? {} : { staffProfile: { vendorId: actorId } };
    const result = await prisma.staffCommissionTransaction.aggregate({
        where,
        _count: { _all: true },
        _sum: { transactionAmount: true, commissionAmount: true },
    });
    const statuses = await prisma.staffCommissionTransaction.groupBy({
        by: ["approvalStatus", "payoutStatus"],
        where,
        _count: { _all: true },
        _sum: { commissionAmount: true },
    });
    return {
        transactionCount: result._count._all,
        transactionAmount: result._sum.transactionAmount ?? new Prisma.Decimal(0),
        commissionAmount: result._sum.commissionAmount ?? new Prisma.Decimal(0),
        statuses,
    };
};

export const getStaffScheduleService = async (staffId: string, actorId: string, roles: string[] = []) => {
    const { profile } = await getManagedStaffProfile(staffId, actorId, roles);
    return prisma.staffWorkingSchedule.findUnique({ where: { staffProfileId: profile.id } });
};

export const saveStaffScheduleService = async (staffId: string, actorId: string, roles: string[] = [], schedule: any) => {
    const { profile, vendorId } = await getManagedStaffProfile(staffId, actorId, roles);
    await prisma.$transaction((tx) => persistStaffProfileRelations(tx, profile.id, vendorId, { schedule }));
    const [updatedSchedule, staff] = await Promise.all([
        getStaffScheduleService(staffId, actorId, roles),
        prisma.salonStaff.findUnique({
            where: { id: staffId },
            select: { id: true, isActive: true, availabilityStatus: true, salon: { select: { id: true, parentId: true } } },
        }),
    ]);
    if (staff) {
        const branchId = staff.salon.parentId ? staff.salon.id : null;
        const location = { salonId: staff.salon.parentId ?? staff.salon.id, branchId, staffId: staff.id };
        publishStaffStatusChanged({ ...location, isActive: staff.isActive, availabilityStatus: staff.availabilityStatus });
        publishSlotAvailabilityUpdated({ ...location, date: currentSalonDate(), status: "SCHEDULE_UPDATED" });
    }
    return updatedSchedule;
};

const privateStaffDocumentDirectory = () =>
    path.resolve(process.env.STAFF_DOCUMENT_STORAGE_DIR || path.join(process.cwd(), "private", "staff-documents"));

export type StaffDocumentUpload = {
    buffer: Buffer;
    originalname: string;
    mimetype: string;
    size: number;
};

export const createStaffDocumentService = async (
    staffId: string,
    actorId: string,
    roles: string[] = [],
    metadata: { documentType: StaffDocumentType; documentNumber?: string; expiryDate?: string },
    file: StaffDocumentUpload,
) => {
    const { profile } = await getManagedStaffProfile(staffId, actorId, roles);
    const extensions: Record<string, string> = {
        "application/pdf": ".pdf",
        "image/jpeg": ".jpg",
        "image/png": ".png",
    };
    const extension = extensions[file.mimetype];
    if (!extension || file.size <= 0 || file.size > 10 * 1024 * 1024) {
        throw { status: 400, code: "INVALID_STAFF_DOCUMENT", message: "Upload a PDF, JPEG, or PNG file up to 10 MB." };
    }
    const storageKey = `${randomUUID()}${extension}`;
    const directory = privateStaffDocumentDirectory();
    const filePath = path.join(directory, storageKey);
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(filePath, file.buffer, { flag: "wx" });
    try {
        const document = await prisma.staffDocument.create({
            data: {
                staffProfileId: profile.id,
                documentType: metadata.documentType,
                encryptedDocumentNumber: metadata.documentNumber ? encrypt(metadata.documentNumber) : null,
                storageKey,
                originalFileName: path.basename(file.originalname).replace(/[^\w.-]/g, "_").slice(0, 120) || `document${extension}`,
                mimeType: file.mimetype,
                expiryDate: toDateOnly(metadata.expiryDate),
            },
        });
        return serializeStaffDocument(document, staffId);
    } catch (error) {
        await fs.rm(filePath, { force: true });
        throw error;
    }
};

const serializeStaffDocument = (document: any, staffId: string) => {
    const number = safeDecrypt(document.encryptedDocumentNumber);
    const normalized = number?.replace(/\s/g, "");
    return {
        id: document.id,
        documentType: document.documentType,
        documentNumber: normalized ? `${"*".repeat(Math.max(4, normalized.length - 4))}${normalized.slice(-4)}` : undefined,
        originalFileName: document.originalFileName,
        mimeType: document.mimeType,
        verificationStatus: document.verificationStatus,
        expiryDate: document.expiryDate,
        uploadedAt: document.uploadedAt,
        downloadUrl: `/api/v1/staff/${staffId}/documents/${document.id}/download`,
    };
};

export const getStaffDocumentsService = async (staffId: string, actorId: string, roles: string[] = []) => {
    const { profile } = await getManagedStaffProfile(staffId, actorId, roles);
    const documents = await prisma.staffDocument.findMany({
        where: { staffProfileId: profile.id },
        orderBy: { uploadedAt: "desc" },
    });
    return documents.map((document) => ({
        ...serializeStaffDocument(document, staffId),
    }));
};

export const getStaffDocumentFileService = async (
    staffId: string,
    documentId: string,
    actorId: string,
    roles: string[] = [],
) => {
    const { profile } = await getManagedStaffProfile(staffId, actorId, roles);
    const document = await prisma.staffDocument.findFirst({
        where: { id: documentId, staffProfileId: profile.id },
    });
    if (!document) throw { status: 404, message: "Staff document not found." };
    const filePath = path.join(privateStaffDocumentDirectory(), path.basename(document.storageKey));
    return { filePath, mimeType: document.mimeType, fileName: document.originalFileName };
};

export const deleteStaffDocumentService = async (
    staffId: string,
    documentId: string,
    actorId: string,
    roles: string[] = [],
) => {
    const { profile } = await getManagedStaffProfile(staffId, actorId, roles);
    const document = await prisma.staffDocument.findFirst({
        where: { id: documentId, staffProfileId: profile.id },
        select: { id: true, storageKey: true },
    });
    if (!document) throw { status: 404, message: "Staff document not found." };
    await prisma.staffDocument.delete({ where: { id: document.id } });
    await fs.rm(path.join(privateStaffDocumentDirectory(), path.basename(document.storageKey)), { force: true });
};

export const getStaffBookingsService = async (staffId: string, actorId: string, roles: string[] = [], query: any = {}) => {
    await getManagedStaffProfile(staffId, actorId, roles);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const where: Prisma.BookingWhereInput = { staffId };
    if (query.status) where.status = query.status;
    const [items, total] = await Promise.all([
        prisma.booking.findMany({
            where,
            include: {
                services: { include: { service: { select: { id: true, name: true } } } },
                customer: { select: { id: true, firstName: true, lastName: true, phone: true, email: true, countryCode: true } },
            },
            orderBy: { bookingDate: "desc" },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.booking.count({ where }),
    ]);
    return {
        items: items.map((booking) => ({
            ...booking,
            customer: bookingCustomerView(booking.customer, booking.guestBooking),
        })),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
};

export const getStaffAttendanceRecordsService = async (staffId: string, actorId: string, roles: string[] = [], query: any = {}) => {
    await getManagedStaffProfile(staffId, actorId, roles);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 100));
    const startDate = query.startDate ? utcDay(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(utcDay(query.endDate).getTime() + 86400000) : undefined;
    const where = {
        staffId,
        ...(query.attendanceStatus || query.status ? { status: query.attendanceStatus ?? query.status } : {}),
        ...(startDate || endDate ? {
            date: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lt: endDate } : {}),
            },
        } : {}),
    };
    const [items, total] = await Promise.all([
        prisma.attendance.findMany({
            where,
            orderBy: [{ date: query.sortOrder === "asc" ? "asc" : "desc" }, { id: "desc" }],
            skip: (page - 1) * limit,
            take: limit,
            include: {
                staff: {
                    include: {
                        user: { select: { firstName: true, lastName: true } },
                        salon: { select: { name: true } },
                    },
                },
            },
        }),
        prisma.attendance.count({ where }),
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

export const getStaffPerformanceService = async (staffId: string, actorId: string, roles: string[] = []) => {
    await getManagedStaffProfile(staffId, actorId, roles);
    const [bookings, reviews, attendance] = await Promise.all([
        prisma.booking.groupBy({
            by: ["status"],
            where: { staffId },
            _count: { _all: true },
            _sum: { totalPaid: true },
        }),
        prisma.review.aggregate({ where: { staffId, status: { in: ["APPROVED", "PUBLISHED"] }, visibility: "PUBLIC" }, _count: { _all: true }, _avg: { rating: true } }),
        prisma.attendance.groupBy({ by: ["status"], where: { staffId }, _count: { _all: true } }),
    ]);
    const done = bookings.find(({ status }) => status === "DONE");
    const totalAttendance = attendance.reduce((sum, item) => sum + item._count._all, 0);
    const presentAttendance = attendance.reduce((sum, item) =>
        sum + (item.status === "PRESENT" ? item._count._all : item.status === "HALF_DAY" ? item._count._all * 0.5 : 0), 0);
    return {
        bookings: bookings.reduce((sum, item) => sum + item._count._all, 0),
        completedBookings: done?._count._all ?? 0,
        completedRevenue: done?._sum.totalPaid ?? 0,
        rating: Number(reviews._avg.rating ?? 0),
        reviewCount: reviews._count._all,
        attendancePercentage: totalAttendance ? Math.round((presentAttendance / totalAttendance) * 100) : 0,
    };
};

export const getStaffProfileCompletionService = async (staffId: string, actorId: string, roles: string[] = []) => {
    const { staff, profile } = await getManagedStaffProfile(staffId, actorId, roles);
    const [user, serviceCount, hasBankDetails, salary, commission, schedule, documentCount] = await Promise.all([
        prisma.user.findUnique({
            where: { id: staff.userId },
            select: { firstName: true, lastName: true, phone: true },
        }),
        prisma.staffService.count({ where: { staffProfileId: profile.id } }),
        prisma.staffBankDetails.count({ where: { staffId: staff.id } }),
        prisma.staffSalaryDetails.count({ where: { staffProfileId: profile.id } }),
        prisma.staffCommissionConfig.count({ where: { staffProfileId: profile.id } }),
        prisma.staffWorkingSchedule.count({ where: { staffProfileId: profile.id } }),
        prisma.staffDocument.count({ where: { staffProfileId: profile.id } }),
    ]);
    const sections = [
        { name: "Personal Information", weight: 20, complete: Boolean(user?.firstName && user.lastName && user.phone) },
        { name: "Employment Information", weight: 20, complete: Boolean(profile.employeeId && profile.joiningDate && profile.employmentStatus) },
        { name: "Professional Information", weight: 15, complete: Boolean(profile.specialization || profile.skills.length || serviceCount || profile.professionalQualification) },
        { name: "Bank Information", weight: 15, complete: hasBankDetails > 0 },
        { name: "Salary and Commission", weight: 10, complete: salary > 0 || commission > 0 },
        { name: "Working Schedule", weight: 10, complete: schedule > 0 },
        { name: "Documents", weight: 10, complete: documentCount > 0 },
    ];
    const missingRequiredFields = [
        ...(!user?.firstName ? ["firstName"] : []),
        ...(!user?.lastName ? ["lastName"] : []),
        ...(!user?.phone ? ["mobileNumber"] : []),
        ...(!profile.joiningDate ? ["joiningDate"] : []),
    ];
    const completedSections = sections.filter(({ complete }) => complete).map(({ name }) => name);
    const pendingSections = sections.filter(({ complete }) => !complete).map(({ name }) => name);
    return {
        completionPercentage: sections.filter(({ complete }) => complete).reduce((total, section) => total + section.weight, 0),
        completedSections,
        pendingSections,
        missingRequiredFields,
    };
};

export const updateStaffEmploymentStatusService = async (
    staffId: string,
    actorId: string,
    roles: string[] = [],
    status: "ACTIVE" | "INACTIVE" | "ON_LEAVE" | "SUSPENDED",
) => {
    const { staff, profile } = await getManagedStaffProfile(staffId, actorId, roles);
    const accountStatusChanged = profile.employmentStatus !== status;
    await prisma.$transaction(async (tx) => {
        await tx.staffProfile.update({ where: { id: profile.id }, data: { employmentStatus: status } });
        await tx.salonStaff.updateMany({
            where: { staffProfileId: profile.id },
            data: { isActive: status === "ACTIVE" || status === "ON_LEAVE", updatedById: actorId },
        });
    });
    const memberships = await prisma.salonStaff.findMany({
        where: { staffProfileId: profile.id },
        select: {
            id: true,
            isActive: true,
            availabilityStatus: true,
            salon: { select: { id: true, parentId: true } },
        },
    });
    for (const membership of memberships) {
        publishStaffStatusChanged({
            salonId: membership.salon.parentId ?? membership.salon.id,
            branchId: membership.salon.parentId ? membership.salon.id : null,
            staffId: membership.id,
            isActive: membership.isActive,
            availabilityStatus: membership.availabilityStatus,
            accountStatusChanged,
        });
    }
    return prisma.salonStaff.findUnique({ where: { id: staff.id }, include: { staffProfile: true } });
};
