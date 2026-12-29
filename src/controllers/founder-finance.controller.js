// Controller for Founder Finance (Module 7)
import { sendSuccess, sendError } from "../lib/response.js";
import * as financeService from "../services/founder-finance.service.js";

/**
 * 7.1 GET /founder/finance/kpis
 */
export const getFinanceKpis = async (req, res, next) => {
  try {
    const granularity = req.query.granularity || "monthly";
    const isSupported = ["monthly", "quarterly"].includes(granularity);

    if (!isSupported) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "granularity must be monthly or quarterly"
      );
    }

    const kpis = await financeService.getFinanceKpis(granularity);
    return sendSuccess(res, kpis);
  } catch (err) {
    return next(err);
  }
};

/**
 * 7.2 GET /founder/finance/pnl
 */
export const getFinancePnl = async (req, res, next) => {
  try {
    // Query parameters arrive as text. Convert the count and let the service
    // validate its range before querying the database.
    let periods = 6;
    if (req.query.periods !== undefined) {
      periods = Number(req.query.periods);
    }
    const granularity = req.query.granularity ?? "monthly";

    const data = await financeService.getFinancePnl(periods, granularity);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 7.3 GET /founder/finance/runway-projection
 */
export const getRunwayProjection = async (req, res, next) => {
  try {
    const scenario = req.query.scenario || "all";
    let months = 12;
    if (req.query.months !== undefined) {
      months = Number(req.query.months);
    }
    const granularity = req.query.granularity ?? "monthly";

    const data = await financeService.getRunwayProjection(scenario, months, granularity);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 7.4 GET /founder/finance/summary
 */
export const getFinanceSummary = async (req, res, next) => {
  try {
    let periods = 6;
    if (req.query.periods !== undefined) {
      periods = Number(req.query.periods);
    }
    const granularity = req.query.granularity ?? "monthly";

    const rows = await financeService.getFinanceSummary(periods, granularity);
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
};

/**
 * 7.5 POST /founder/finance/invoices
 */
export const createInvoice = async (req, res, next) => {
  try {
    const { salonId, items, gstPercent, dueDate, notes } = req.body;
    if (!salonId) {
      return sendError(res, 400, "VALIDATION_ERROR", "salonId is required");
    }

    const invoice = await financeService.createInvoice({
      salonId,
      items,
      gstPercent,
      dueDate,
      notes,
    });

    return sendSuccess(res, invoice, {}, 201);
  } catch (err) {
    return next(err);
  }
};
