import prisma from "../lib/prisma.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { UserRole } from "../../generated/prisma/enums.ts";
import crypto from "node:crypto";
import { sendPasswordResetEmail } from "../lib/mailer.js";

const RESET_TOKEN_TTL_MINUTES = 15;

// Fields we want to return to the frontend
const userFields = {
  id: true,
  name: true,
  email: true,
  mobile: true,
  role: true,
  isActive: true,
  isEmailVerified: true,
  createdAt: true,
};

const createAccessToken = (user) => {
  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, {
    expiresIn: "10h",
  });
};

const createRefreshToken = () => {
  return crypto.randomBytes(48).toString("hex");
};

const hashToken = (token) => {
  return crypto.createHash("sha256").update(token).digest("hex");
};

// REGISTER USER
export const register = async (req, res, next) => {
  try {
    // 1. Get data from request body
    const { name, email, password, role, mobile } = req.body;

    // 2. Check required fields
    if (!name || !email || !password || !mobile || !String(mobile).trim()) {
      return res.status(400).json({
        success: false,
        message: "Name, email, mobile, and password are required",
      });
    }

    // 3. Check password length
    if (password.length < 4) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 4 characters",
      });
    }

    // 4. Validate the role
    if (role && !Object.values(UserRole).includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user role",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedMobile = String(mobile).trim();

    // 5. Check if email or mobile already exists
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email: normalizedEmail }, { mobile: normalizedMobile }],
      },
    });

    if (existingUser) {
      const isEmailMatch = existingUser.email.toLowerCase() === normalizedEmail;
      return res.status(409).json({
        success: false,
        message: isEmailMatch
          ? "Email already registered"
          : "Mobile number already registered",
      });
    }

    // 6. Hash the password
    const hashedPassword = await bcrypt.hash(password, 10);

    // 7. Create the user
    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        mobile: normalizedMobile,
        password: hashedPassword,
        role: role || UserRole.SALES_EXECUTIVE,
      },
      select: userFields,
    });

    const refreshToken = createRefreshToken();

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const accessToken = createAccessToken(user);

    return res.status(200).json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          mobile: user.mobile,
          role: user.role,
        },
      },
      meta: {},
    });
  } catch (error) {
    console.error("Registration error:", error);

    // Duplicate email or mobile (handled if race condition occurs)
    if (error.code === "P2002") {
      const target = error.meta?.target;
      const isMobile =
        (Array.isArray(target) && target.includes("mobile")) ||
        (typeof target === "string" && target.includes("mobile"));
      return res.status(409).json({
        success: false,
        message: isMobile
          ? "Mobile number already registered"
          : "Email already registered",
      });
    }

    return next(error);
  }
};

// POST /auth/login
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email or mobile and password are required",
      });
    }

    const user = await prisma.user.findUnique({
      where: {
        email: email.trim().toLowerCase(),
      },
    });

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Account is inactive",
      });
    }

    const refreshToken = createRefreshToken();

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const accessToken = createAccessToken(user);

    return res.status(200).json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          mobile: user.mobile,
          role: user.role,
        },
      },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// POST /auth/refresh
export const refresh = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({
        success: false,
        message: "Refresh token is required",
      });
    }

    const tokenHash = hashToken(refreshToken);

    const session = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired refresh token",
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: "Session is no longer valid",
      });
    }

    // Rotate refresh tokens: revoke the old token before issuing a new one.
    const newRefreshToken = createRefreshToken();

    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      }),
      prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(newRefreshToken),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        accessToken: createAccessToken(user),
        refreshToken: newRefreshToken,
      },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// POST /auth/logout
export const logout = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({
        success: false,
        message: "Refresh token is required",
      });
    }

    await prisma.refreshToken.updateMany({
      where: {
        tokenHash: hashToken(refreshToken),
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return res.status(200).json({
      success: true,
      data: { message: "Logged out successfully" },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// GET /auth/me
export const getMe = async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: userFields,
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Account is inactive",
      });
    }

    const rolePermissions = await prisma.rolePermission.findMany({
      where: { role: user.role },
      select: { permission: true },
    });

    const assignedPermissions = rolePermissions.map((item) => item.permission);

    const activePermissions = await prisma.permission.findMany({
      where: {
        key: { in: assignedPermissions },
        isActive: true,
      },
      select: { key: true },
      orderBy: { key: "asc" },
    });

    const permissions = activePermissions.map((item) => item.key);
    if (assignedPermissions.includes("*") && !permissions.includes("*")) {
      permissions.unshift("*");
    }

    // Superuser guarantee for FOUNDER and ADMIN:
    // If permissions array is empty (e.g. database reset without seed-permissions, or unassigned),
    // load all cataloged active permissions so Founder/Admin UI always has full access.
    if (user.role === "FOUNDER" || user.role === "ADMIN") {
      if (permissions.length === 0) {
        const allActivePermissions = await prisma.permission.findMany({
          where: { isActive: true },
          select: { key: true },
          orderBy: { key: "asc" },
        });
        permissions.push(...allActivePermissions.map((item) => item.key));
      }
      if (!permissions.includes("*")) {
        permissions.unshift("*");
      }
    }

    const avatar = user.name ? user.name.charAt(0).toUpperCase() : "S";
    const workspaceName = "ZippSalon HQ";

    return res.status(200).json({
      success: true,
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        role: user.role,
        region: user.region,
        avatar,
        workspaceName,
        permissions,
        user: {
          ...user,
          avatar,
          workspaceName,
          permissions,
        },
      },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// POST /auth/forgot-password
export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    if (!process.env.FRONTEND_URL) {
      throw new Error("FRONTEND_URL must be set in your .env file");
    }

    const user = await prisma.user.findUnique({
      where: { email: String(email).trim().toLowerCase() },
    });

    // Do not reveal whether an account exists.
    if (user && user.isActive) {
      const token = crypto.randomBytes(32).toString("hex");

      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetPasswordToken: hashToken(token),
          resetPasswordExpires: new Date(
            Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000,
          ),
        },
      });

      // The email gets the raw token; only its hash is stored.
      const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${token}`;

      try {
        await sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          resetUrl,
          expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
        });
      } catch (mailError) {
        console.error("Password reset email error:", mailError);

        await prisma.user.update({
          where: { id: user.id },
          data: { resetPasswordToken: null, resetPasswordExpires: null },
        });

        return res.status(500).json({
          success: false,
          message: "Unable to send password-reset email",
        });
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        message:
          "If the account exists, password-reset instructions will be sent",
      },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// POST /auth/reset-password  (body: {token, newPassword})
// POST /auth/reset-password/:token  (body: {newPassword}) - the link in the email
export const resetPassword = async (req, res, next) => {
  try {
    const token = req.params.token || req.body.token;
    const newPassword = req.body.newPassword ?? req.body.password;

    if (
      typeof token !== "string" ||
      !token ||
      typeof newPassword !== "string" ||
      !newPassword
    ) {
      return res.status(400).json({
        success: false,
        message: "Token and newPassword are required",
      });
    }

    if (newPassword.length < 8) {
      return res.status(422).json({
        success: false,
        message: "Password must contain at least 8 characters",
      });
    }

    const user = await prisma.user.findFirst({
      where: {
        resetPasswordToken: hashToken(token),
        resetPasswordExpires: { gt: new Date() },
        isActive: true,
      },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset token",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          password: hashedPassword,
          resetPasswordToken: null,
          resetPasswordExpires: null,
        },
      }),
      // Invalidate existing refresh-token sessions after a password reset.
      prisma.refreshToken.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: { message: "Password reset successfully" },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};
