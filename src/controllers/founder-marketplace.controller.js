// Controller for Founder Marketplace (Module 8)
import { sendSuccess } from "../lib/response.js";
import * as marketplaceService from "../services/founder-marketplace.service.js";

/**
 * 8.1 GET /founder/marketplace/kpis
 */
export const getMarketplaceKpis = async (req, res, next) => {
  try {
    const range = req.query.range || "30d";
    const kpis = await marketplaceService.getMarketplaceKpis(range);
    return sendSuccess(res, kpis);
  } catch (err) {
    return next(err);
  }
};

/**
 * 8.2 GET /founder/marketplace/gmv-trend
 */
export const getMarketplaceGmvTrend = async (req, res, next) => {
  try {
    const months = req.query.months === undefined ? 6 : Number(req.query.months);
    const data = await marketplaceService.getMarketplaceGmvTrend(months);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 8.3 GET /founder/marketplace/categories
 */
export const getMarketplaceCategories = async (req, res, next) => {
  try {
    const range = req.query.range || "30d";
    const limit = req.query.limit === undefined ? 5 : Number(req.query.limit);
    const data = await marketplaceService.getMarketplaceCategories(range, limit);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 8.4 GET /founder/marketplace/vendors
 */
export const getMarketplaceVendors = async (req, res, next) => {
  try {
    const range = req.query.range || "30d";
    const limit = req.query.limit === undefined ? 10 : Number(req.query.limit);
    const rows = await marketplaceService.getMarketplaceVendors(range, limit);
    return sendSuccess(res, rows);
  } catch (err) {
    return next(err);
  }
};

