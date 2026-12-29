// Controller for Founder Customer Success (Module 5)
import prisma from "../lib/prisma.js";
import { sendSuccess, sendError } from "../lib/response.js";
import * as csService from "../services/founder-cs.service.js";
import { HEALTH_CONFIG } from "../config/founder.config.js";

/**
 * 5.1 GET /founder/cs/kpis
 */
export const getCsKpis = async (req, res, next) => {
  try {
    const kpis = await csService.getCsKpis();
    return sendSuccess(res, kpis);
  } catch (err) {
    return next(err);
  }
};

/**
 * 5.2 GET /founder/cs/nps-trend
 */
export const getNpsTrend = async (req, res, next) => {
  try {
    const months = req.query.months === undefined ? 6 : Number(req.query.months);
    const data = await csService.getNpsTrend(months);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 5.3 GET /founder/cs/tickets-trend
 */
export const getTicketsTrend = async (req, res, next) => {
  try {
    const months = req.query.months === undefined ? 6 : Number(req.query.months);
    const data = await csService.getTicketsTrend(months);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 5.4 GET /founder/cs/low-health-accounts
 */
export const getLowHealthAccounts = async (req, res, next) => {
  try {
    const threshold = req.query.threshold === undefined ? HEALTH_CONFIG.threshold : Number(req.query.threshold);
    const limit = req.query.limit === undefined ? 20 : Number(req.query.limit);
    const rows = await csService.getLowHealthAccounts(threshold, limit);
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
};

/**
 * 5.5 PUT /founder/cs/accounts/:salonId/action
 * Set the next outreach action (Call scheduled, Needs outreach, Email sent)
 */
export const updateAccountAction = async (req, res, next) => {
  try {
    const { salonId } = req.params;
    const { action, note, dueDate } = req.body;

    if (!action) {
      return sendError(res, 400, "VALIDATION_ERROR", "action is required");
    }

    const salon = await prisma.salon.findUnique({ where: { id: salonId } });
    if (!salon) {
      return sendError(res, 404, "NOT_FOUND", "Salon not found");
    }

    // Record action as training request / task or alert note
    await prisma.alert.create({
      data: {
        severity: "info",
        source: "customer-success",
        title: `CS Action: ${action} - ${salon.name}`,
        subtitle: note || `Action ${action} scheduled`,
        status: "open",
      },
    });

    return sendSuccess(res, {
      salonId,
      action,
      note: note || null,
      dueDate: dueDate || null,
      status: "scheduled",
    });
  } catch (err) {
    return next(err);
  }
};

