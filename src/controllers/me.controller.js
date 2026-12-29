// Controller for User Preferences (/me/preferences)
import prisma from "../lib/prisma.js";
import { sendSuccess, sendError } from "../lib/response.js";

/**
 * GET /me/preferences
 * Returns current user's preferences: theme, defaultRange, lastView
 */
export const getPreferences = async (req, res, next) => {
  try {
    let pref = await prisma.userPreference.findUnique({
      where: { userId: req.userId },
      select: {
        theme: true,
        defaultRange: true,
        lastView: true,
      },
    });

    if (!pref) {
      pref = {
        theme: "light",
        defaultRange: "30d",
        lastView: "dashboard",
      };
    }

    return sendSuccess(res, pref);
  } catch (error) {
    return next(error);
  }
};

/**
 * PUT /me/preferences
 * Saves theme, defaultRange, lastView
 */
export const updatePreferences = async (req, res, next) => {
  try {
    const { theme, defaultRange, lastView } = req.body || {};

    const updated = await prisma.userPreference.upsert({
      where: { userId: req.userId },
      create: {
        userId: req.userId,
        theme: theme || "light",
        defaultRange: defaultRange || "30d",
        lastView: lastView || "dashboard",
      },
      update: {
        ...(theme !== undefined ? { theme } : {}),
        ...(defaultRange !== undefined ? { defaultRange } : {}),
        ...(lastView !== undefined ? { lastView } : {}),
      },
      select: {
        theme: true,
        defaultRange: true,
        lastView: true,
      },
    });

    return sendSuccess(res, updated);
  } catch (error) {
    return next(error);
  }
};

