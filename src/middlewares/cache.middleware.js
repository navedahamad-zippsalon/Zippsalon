// In-memory 60s cache middleware for Founder Dashboard aggregate endpoints
import { CACHE_TTL_MS } from "../config/founder.config.js";

const cacheStore = new Map();

/**
 * Express middleware that caches successful GET JSON responses in memory.
 * - Cache key: baseUrl + path + sorted query string (excluding 'refresh')
 * - Bypassed when query param ?refresh=true is provided
 * - Sets meta.cached: true on cache hits, meta.cached: false on cache misses
 */
export const cacheMiddleware = (ttlMs = CACHE_TTL_MS) => {
  return (req, res, next) => {
    // Only cache GET requests
    if (req.method !== "GET") {
      return next();
    }

    // Calendar events change through CRUD, so always read their current state.
    // Cover both the normal /dashboard/calendar path and its /calendar alias.
    const isCalendarRequest = /^\/(?:dashboard\/)?calendar(?:\/|$)/.test(req.path);
    if (isCalendarRequest) {
      res.setHeader("Cache-Control", "no-store");
      return next();
    }

    const isRefresh = req.query.refresh === "true" || req.query.refresh === true;

    // Create sorted query string without 'refresh'
    const queryEntries = Object.entries(req.query)
      .filter(([k]) => k !== "refresh")
      .sort(([a], [b]) => a.localeCompare(b));
    const queryStr = new URLSearchParams(queryEntries).toString();
    const cacheKey = `${req.baseUrl || ""}${req.path}${queryStr ? `?${queryStr}` : ""}`;

    const now = Date.now();
    const cachedEntry = cacheStore.get(cacheKey);

    if (!isRefresh && cachedEntry && now - cachedEntry.savedAt < ttlMs) {
      const payload = {
        ...cachedEntry.body,
        meta: {
          ...cachedEntry.body?.meta,
          cached: true,
        },
      };
      return res.status(cachedEntry.status).json(payload);
    }

    // Intercept res.json to capture response
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 300 && body && body.success) {
        if (body.meta) {
          body.meta.cached = false;
        }
        cacheStore.set(cacheKey, {
          status: res.statusCode,
          body,
          savedAt: Date.now(),
        });
      }
      return originalJson(body);
    };

    next();
  };
};

/**
 * Clears the cache store completely or by key prefix.
 */
export const clearCache = (prefix = "") => {
  if (!prefix) {
    cacheStore.clear();
  } else {
    for (const key of cacheStore.keys()) {
      if (key.startsWith(prefix)) {
        cacheStore.delete(key);
      }
    }
  }
};

