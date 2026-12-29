import prisma from "../lib/prisma.js";
import bcrypt from "bcrypt";
import { ROLE_RANK } from "../lib/hierarchy.js";
import { fail } from "../lib/helpers.js";

const userSelect = {
  id: true,
  name: true,
  email: true,
  mobile: true,
  role: true,
  region: true,
  isActive: true,
  isEmailVerified: true,
  createdAt: true,
  updatedAt: true,
};

const validSortFields = new Set([
  "name",
  "email",
  "mobile",
  "role",
  "createdAt",
]);

const MIN_PASSWORD = 8;

export const ensureCityMaster = async (cityName) => {
  if (!cityName) return null;
  const trimmed = String(cityName).trim();
  if (!trimmed) return null;

  // Defensive fallback if prisma.master is unavailable (e.g. unit test mocks)
  if (!prisma?.master || typeof prisma.master.findFirst !== "function") {
    return trimmed;
  }

  try {
    const existing = await prisma.master.findFirst({
      where: {
        type: "cities",
        label: { equals: trimmed, mode: "insensitive" },
      },
      select: { id: true, label: true },
    });

    if (existing?.label) {
      return existing.label;
    }

    const last = await prisma.master.findFirst({
      where: { type: "cities" },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    const order = last?.sortOrder ? last.sortOrder + 1 : 1;

    const created = await prisma.master.create({
      data: {
        type: "cities",
        label: trimmed,
        sortOrder: order,
        active: true,
      },
      select: { id: true, label: true },
    });

    return created?.label || trimmed;
  } catch {
    return trimmed;
  }
};


// GET /users?page=1&limit=10&q=john&role=SALES_HEAD&status=active
export const getAllUsers = async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10),
    );

    const q = String(req.query.q || "").trim();
    const { role, status, region } = req.query;

    const [sortField = "createdAt", sortDirection = "desc"] = String(
      req.query.sort || "createdAt:desc",
    ).split(":");

    if (
      !validSortFields.has(sortField) ||
      !["asc", "desc"].includes(sortDirection)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid sort parameter",
      });
    }

    const where = {};

    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { mobile: { contains: q, mode: "insensitive" } },
      ];
    }

    if (role) where.role = role;
    if (region) where.region = String(region).trim();

    if (status === "active") where.isActive = true;
    else if (status === "inactive") where.isActive = false;
    else if (status) {
      return res.status(400).json({
        success: false,
        message: "Status must be active or inactive",
      });
    }

    // IMPORTANT:
    // Add the logged-in user's permitted region/ownership scope here.
    // Do not trust region filters supplied by the frontend as authorization.

    const [users, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: { [sortField]: sortDirection },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      data: users,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

// GET /users/:id
export const getUserById = async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: userSelect,
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: user,
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// POST /users
export const createUser = async (req, res, next) => {
  try {
    const { name, email, mobile, role, password } = req.body;
    const rawRegion = req.body.region ?? req.body.city;

    if (!name || !email || !role || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email, role, and password are required",
      });
    }

    // Role escalation & hierarchical authority check
    const callerRank = req.user?.role ? (ROLE_RANK[req.user.role] ?? 0) : 100;
    const targetRank = ROLE_RANK[role] ?? 0;
    // QC accounts are managed by Founder and Admin, outside the sales hierarchy.
    if (role === "QUALITY_CHECKER" && !["FOUNDER", "ADMIN"].includes(req.user?.role)) {
      return fail(res, 403, "Only Founder and Admin can create a Quality Checker");
    }
    if (targetRank >= callerRank && callerRank < 100) {
      return fail(res, 403, "Cannot create user with equal or higher role rank");
    }

    if (password.length < MIN_PASSWORD) {
      return res.status(422).json({
        success: false,
        message: `Password must be at least ${MIN_PASSWORD} characters`,
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: normalizedEmail },
          ...(mobile ? [{ mobile: String(mobile).trim() }] : []),
        ],
      },
      select: { id: true, email: true },
    });

    if (existingUser) {
      const isMobile = existingUser.email.toLowerCase() !== normalizedEmail;
      return res.status(409).json({
        success: false,
        message: isMobile ? "Mobile number is already registered" : "Email is already registered",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const resolvedRegion = rawRegion ? await ensureCityMaster(rawRegion) : null;

    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        mobile:
          mobile === undefined || mobile === null || mobile === ""
            ? null
            : String(mobile).trim(),
        role,
        region: resolvedRegion,
        password: hashedPassword,
      },
      select: userSelect,
    });

    return res.status(201).json({
      success: true,
      data: user,
      meta: {},
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "Email is already exists",
      });
    }

    return next(error);
  }
};

// PUT /users/:id
export const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    const { name, email, mobile, role, password } = req.body;
    const rawRegion = req.body.region !== undefined ? req.body.region : req.body.city;

    const existingUser = await prisma.user.findUnique({
      where: { id },
      select: { id: true, isActive: true, role: true },
    });

    if (!existingUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const callerRank = req.user?.role ? (ROLE_RANK[req.user.role] ?? 0) : 100;

    if ((role === "QUALITY_CHECKER" || existingUser.role === "QUALITY_CHECKER") &&
        !["FOUNDER", "ADMIN"].includes(req.user?.role)) {
      return fail(res, 403, "Only Founder and Admin can manage a Quality Checker");
    }

    // Senior lock: Cannot modify a user with higher role rank (unless Founder/100)
    if (existingUser.role && callerRank < 100) {
      const existingRank = ROLE_RANK[existingUser.role] ?? 0;
      if (existingRank > callerRank) {
        return fail(res, 403, "Cannot modify a user with a higher role rank");
      }
    }

    // Role escalation guard: Cannot assign role with equal or higher role rank than caller
    if (role !== undefined && callerRank < 100) {
      const targetRank = ROLE_RANK[role] ?? 0;
      if (targetRank >= callerRank) {
        return fail(res, 403, "Cannot assign role with equal or higher role rank");
      }
    }

    const data = {};

    if (name !== undefined) data.name = name.trim();
    if (email !== undefined) data.email = email.trim().toLowerCase();
    if (mobile !== undefined)
      data.mobile =
        mobile === null || mobile === "" ? null : String(mobile).trim();
    if (role !== undefined) data.role = role;
    if (rawRegion !== undefined)
      data.region =
        rawRegion === null || rawRegion === ""
          ? null
          : await ensureCityMaster(rawRegion);

    if (password !== undefined) {
      if (password.length < 8) {
        return res.status(422).json({
          success: false,
          message: "Password must contain at least 8 characters",
        });
      }

      data.password = await bcrypt.hash(password, 12);
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data,
      select: userSelect,
    });

    return res.status(200).json({
      success: true,
      data: updatedUser,
      meta: {},
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "Email already exists",
      });
    }

    return next(error);
  }
};

// DELETE or PATCH /users/:id
// Update user active status (deactivate or reactivate) and revoke active sessions when deactivating
export const deactivateUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, isActive: true },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Accept flag value from body or query, default to false (deactivate)
    const flag = req.body?.isActive ?? req.body?.active ?? req.query?.isActive;
    const targetStatus =
      flag !== undefined
        ? Boolean(flag === true || flag === "true" || flag === 1 || flag === "1")
        : false;

    if (user.isActive === targetStatus) {
      return res.status(422).json({
        success: false,
        message: targetStatus
          ? "User is already active"
          : "User is already inactive",
      });
    }

    if (targetStatus) {
      // Reactivate user
      await prisma.user.update({
        where: { id },
        data: { isActive: true },
      });

      return res.status(200).json({
        success: true,
        data: { message: "User reactivated successfully" },
        meta: {},
      });
    } else {
      // Deactivate user and revoke sessions
      await prisma.$transaction([
        prisma.user.update({
          where: { id },
          data: { isActive: false },
        }),
        prisma.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);

      return res.status(200).json({
        success: true,
        data: { message: "User deactivated successfully" },
        meta: {},
      });
    }
  } catch (error) {
    return next(error);
  }
};
