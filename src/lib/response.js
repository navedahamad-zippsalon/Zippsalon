// Standard response envelopes for ZippSalon API
import { formatIstIso } from "./date-helpers.js";

/**
 * Standard Success Envelope:
 * {
 *   "success": true,
 *   "data": ...,
 *   "meta": {
 *     "asOf": "2026-11-14T00:30:00.000+05:30",
 *     "cached": false
 *   }
 * }
 */
export const sendSuccess = (res, data, meta = {}, statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    data,
    meta: {
      asOf: meta.asOf || formatIstIso(new Date()),
      cached: Boolean(meta.cached),
      ...meta,
    },
  });
};

/**
 * Standard Error Envelope:
 * {
 *   "success": false,
 *   "error": {
 *     "code": "VALIDATION_ERROR",
 *     "message": "...",
 *     "details": []
 *   }
 * }
 */
export const sendError = (res, statusCode, code, message, details = []) => {
  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      details: Array.isArray(details) ? details : [details],
    },
    // Top-level message kept for backwards compatibility with existing CRM tests
    message,
  });
};

