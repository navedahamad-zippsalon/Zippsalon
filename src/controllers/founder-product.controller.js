// Controller for Founder Product & Technology (Module 6)
import { sendSuccess } from "../lib/response.js";
import * as productService from "../services/founder-product.service.js";

/**
 * 6.1 GET /founder/product/kpis
 */
export const getProductKpis = async (req, res, next) => {
  try {
    const kpis = await productService.getProductKpis();
    return sendSuccess(res, kpis);
  } catch (err) {
    return next(err);
  }
};

/**
 * 6.2 GET /founder/product/dau-mau
 */
export const getDauMauTrend = async (req, res, next) => {
  try {
    const months = req.query.months === undefined ? 6 : Number(req.query.months);
    const data = await productService.getDauMauTrend(months);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 6.3 GET /founder/product/bookings-split
 */
export const getBookingsSplit = async (req, res, next) => {
  try {
    const months = req.query.months === undefined ? 6 : Number(req.query.months);
    const data = await productService.getBookingsSplit(months);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 6.4 GET /founder/product/engineering-health
 */
export const getEngineeringHealth = async (req, res, next) => {
  try {
    const data = await productService.getEngineeringHealth();
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

