// Controller for Founder Dashboard Home (Module 2)
import { sendSuccess } from "../lib/response.js";
import * as dashboardService from "../services/founder-dashboard.service.js";
import * as calendarService from "../services/founder-calendar.service.js";

/**
 * 2.1 GET /founder/dashboard/summary
 */
export const getSummary = async (req, res, next) => {
  try {
    const range = req.query.range || "today";
    const data = await dashboardService.getDashboardSummary(range);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 2.2 GET /founder/dashboard/kpis
 */
export const getKpis = async (req, res, next) => {
  try {
    const range = req.query.range || "today";
    const data = await dashboardService.getDashboardKpis(range);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 2.3 GET /founder/dashboard/revenue-vs-target
 */
export const getRevenueVsTarget = async (req, res, next) => {
  try {
    const months = req.query.months === undefined ? 6 : Number(req.query.months);
    const data = await dashboardService.getRevenueVsTarget(months);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 2.4 GET /founder/dashboard/mrr-trend
 */
export const getMrrTrend = async (req, res, next) => {
  try {
    const months = req.query.months === undefined ? 6 : Number(req.query.months);
    const data = await dashboardService.getMrrTrend(months);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 2.5 GET /founder/dashboard/growth-trend
 */
export const getGrowthTrend = async (req, res, next) => {
  try {
    const months = req.query.months === undefined ? 6 : Number(req.query.months);
    const data = await dashboardService.getGrowthTrend(months);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 2.6 GET /founder/dashboard/revenue-mix
 */
export const getRevenueMix = async (req, res, next) => {
  try {
    const range = req.query.range || "30d";
    const data = await dashboardService.getRevenueMix(range);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 2.7 GET /founder/dashboard/funnel
 */
export const getFunnel = async (req, res, next) => {
  try {
    const range = req.query.range || "qtd";
    const data = await dashboardService.getQuarterlyFunnel(range);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 2.8 GET /founder/dashboard/renewal-forecast
 */
export const getRenewalForecast = async (req, res, next) => {
  try {
    const days = req.query.days === undefined ? 90 : Number(req.query.days);
    const data = await dashboardService.getRenewalForecast(days);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 2.9 GET /founder/dashboard/insights
 */
export const getInsights = async (req, res, next) => {
  try {
    const limit = req.query.limit === undefined ? 5 : Number(req.query.limit);
    const data = await dashboardService.getInsights(limit);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 2.10 GET /founder/dashboard/alerts
 */
export const getAlerts = async (req, res, next) => {
  try {
    const status = req.query.status || "open";
    const data = await dashboardService.getAlerts(status);
    return sendSuccess(res, data.alerts, data.meta);
  } catch (err) {
    return next(err);
  }
};

// Calendar controllers read the request, call the service and send the response.
// Validation, month filtering and database operations live in the calendar service.
export const getCalendar = async (req, res, next) => {
  try {
    const events = await calendarService.getCalendarEvents(req.userId, req.query);
    return sendSuccess(res, events);
  } catch (error) {
    return next(error);
  }
};

export const createCalendarEvent = async (req, res, next) => {
  try {
    const event = await calendarService.createCalendarEvent(req.userId, req.body);
    return sendSuccess(res, event, {}, 201);
  } catch (error) {
    return next(error);
  }
};

export const updateCalendarEvent = async (req, res, next) => {
  try {
    const event = await calendarService.updateCalendarEvent(req.userId, req.params.id, req.body);
    return sendSuccess(res, event);
  } catch (error) {
    return next(error);
  }
};

export const deleteCalendarEvent = async (req, res, next) => {
  try {
    const result = await calendarService.deleteCalendarEvent(req.userId, req.params.id);
    return sendSuccess(res, result);
  } catch (error) {
    return next(error);
  }
};
