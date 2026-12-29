const PRISMA_ERROR_MAP = {
  P2002: { status: 409, message: "A record with this value already exists", code: "CONFLICT" },
  P2003: { status: 400, message: "Referenced record does not exist", code: "VALIDATION_ERROR" },
  P2024: { status: 503, message: "Database connection timed out", code: "SERVICE_UNAVAILABLE" },
  P2025: { status: 404, message: "Record not found", code: "NOT_FOUND" },
};

const STATUS_CODE_MAP = {
  400: "VALIDATION_ERROR",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  422: "BUSINESS_RULE_ERROR",
  429: "RATE_LIMIT_EXCEEDED",
  503: "SERVICE_UNAVAILABLE",
};

const resolveError = (err) => {
  if (err?.code && PRISMA_ERROR_MAP[err.code]) {
    return PRISMA_ERROR_MAP[err.code];
  }

  if (err?.type === "entity.parse.failed") {
    return { status: 400, message: "Invalid JSON payload", code: "VALIDATION_ERROR" };
  }

  const status = err?.status || err?.statusCode || 500;
  const isDev = process.env.NODE_ENV === "development";
  const message =
    status >= 500 && !isDev
      ? "Internal server error"
      : err?.message || "Internal server error";

  const code = err?.errorCode || STATUS_CODE_MAP[status] || "INTERNAL_SERVER_ERROR";

  return { status, message, code };
};

const errorHandler = (err, req, res, next) => {
  console.error("🚨 Unhandled error:", err);

  if (res.headersSent) {
    return next(err);
  }

  const { status, message, code } = resolveError(err);

  return res.status(status).json({
    success: false,
    error: {
      code,
      message,
      details: err?.details || [],
    },
    message,
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
};

export default errorHandler;
