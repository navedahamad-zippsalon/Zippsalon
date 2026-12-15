import { Request, Response, NextFunction } from "express";
import logger from "../../infrastructure/logger/logger";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { JsonWebTokenError, TokenExpiredError } from "jsonwebtoken";
import { createTranslator } from "../../modules/i18n/i18n.translations";

type RequestWithBillingContext = Request & {
    user?: { userId: string; roles: string[]; salonId?: string };
};

const stringField = (value: unknown) =>
    typeof value === "string" && value.trim() ? value.trim() : undefined;

export const errorHandler = (
    err: any,
    req: Request,
    res: Response,
    next: NextFunction
) => {
    const t = req.t ?? createTranslator(req.language ?? "en");
    const requestWithContext = req as RequestWithBillingContext;
    const body = typeof req.body === "object" && req.body !== null
        ? req.body as Record<string, unknown>
        : {};
    const payment = typeof body.payment === "object" && body.payment !== null
        ? body.payment as Record<string, unknown>
        : {};
    const requestPath = (typeof req.originalUrl === "string" ? req.originalUrl : req.path).split("?")[0];
    const isBillingRequest = requestPath.startsWith("/api/v1/billing");
    const isReferralRequest = requestPath.includes("referral");
    const isWalletRequest = requestPath.includes("wallet")
        || requestPath.includes("payment-wallet")
        || requestPath.includes("refund")
        || requestPath.includes("/payments")
        || requestPath.includes("/finance/")
        || requestPath.includes("payout-account")
        || requestPath.includes("commission")
        || requestPath.includes("settlement");
    const includeNullData = isWalletRequest || isReferralRequest;
    const isInvoicePaymentRequest = isBillingRequest
        && req.method === "POST"
        && /\/invoices\/[^/]+\/payments$/.test(requestPath);
    const prismaCode = err instanceof Prisma.PrismaClientKnownRequestError ? err.code : undefined;
    logger.error("request_error", {
        requestId: res.getHeader("X-Request-ID"),
        path: req.path,
        method: req.method,
        errorName: err?.name,
        errorMessage: err?.message,
        ...(prismaCode ? { prismaCode } : {}),
        ...(process.env.NODE_ENV === "development" && err?.stack ? { stack: err.stack } : {}),
        ...(isBillingRequest ? {
            actorId: requestWithContext.user?.userId,
            vendorId: requestWithContext.user?.roles.includes("VENDOR")
                ? requestWithContext.user.userId
                : undefined,
            salonId: requestWithContext.user?.salonId ?? stringField(body.salonId),
            branchId: stringField(body.branchId) ?? stringField(req.query?.branchId) ?? null,
            billId: stringField(req.params?.id)
                ?? stringField(body.invoiceId)
                ?? stringField(body.billId),
            paymentMethod: stringField(body.method)
                ?? stringField(body.paymentMethod)
                ?? stringField(payment.method),
        } : {}),
    });

    if (err instanceof ZodError) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: t("errors.validation_failed"),
            messageKey: "errors.validation_failed",
            ...(includeNullData ? { data: null } : {}),
            errors: err.issues.map((issue) => {
                const details = issue as typeof issue & {
                    input?: unknown;
                    format?: string;
                    origin?: string;
                    minimum?: number;
                    maximum?: number;
                };
                let messageKey = "validation.invalid_value";
                let variables: Record<string, string | number> | undefined;
                const field = issue.path.join(".") || "unknown";
                if (issue.code === "invalid_type" && details.input === undefined) {
                    messageKey = "validation.required";
                } else if (issue.code === "invalid_format" && details.format === "email") {
                    messageKey = "validation.invalid_email";
                } else if (field.toLowerCase().includes("phone") && (issue.code === "invalid_format" || issue.code === "custom")) {
                    messageKey = "validation.invalid_phone";
                } else if (field === "amount") {
                    messageKey = "expenses.invalid_amount";
                } else if (field === "expenseDate") {
                    messageKey = "expenses.date_invalid";
                } else if (field === "categoryId") {
                    messageKey = "expenses.category_required";
                } else if (field === "paymentMethod") {
                    messageKey = "expenses.payment_method_required";
                } else if (field === "salonId") {
                    messageKey = "expenses.salon_required";
                } else if (issue.code === "too_small" && details.origin === "string" && typeof details.minimum === "number") {
                    messageKey = "validation.min_length";
                    variables = { field, min: details.minimum };
                } else if (issue.code === "too_big" && details.origin === "string" && typeof details.maximum === "number") {
                    messageKey = "validation.max_length";
                    variables = { field, max: details.maximum };
                }
                return {
                    field,
                    message: t(messageKey, undefined, variables),
                    messageKey,
                    code: issue.code,
                };
            }),
        });
    }

    if (err instanceof TokenExpiredError) {
        return res.status(401).json({ success: false, message: t("errors.session_expired"), messageKey: "errors.session_expired", ...(includeNullData ? { data: null } : {}) });
    }
    if (err instanceof JsonWebTokenError) {
        return res.status(401).json({ success: false, message: t("errors.invalid_token"), messageKey: "errors.invalid_token", ...(includeNullData ? { data: null } : {}) });
    }

    if (err?.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ success: false, message: t("errors.upload_too_large"), messageKey: "errors.upload_too_large" });
    }

    if (err?.code === "LIMIT_UNEXPECTED_FILE") {
        return res.status(400).json({ success: false, message: t("errors.unexpected_upload_field"), messageKey: "errors.unexpected_upload_field" });
    }

    if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") return res.status(409).json({ success: false, message: t("errors.record_conflict"), messageKey: "errors.record_conflict", ...(includeNullData ? { data: null } : {}) });
        if (err.code === "P2025") return res.status(404).json({ success: false, message: t("errors.not_found"), messageKey: "errors.not_found", ...(includeNullData ? { data: null } : {}) });
        if (err.code === "P2003") return res.status(400).json({ success: false, message: t("errors.invalid_related_record"), messageKey: "errors.invalid_related_record", ...(includeNullData ? { data: null } : {}) });
        if (err.code === "P2021" || err.code === "P2022") {
            return res.status(503).json({
                success: false,
                code: "DATABASE_SCHEMA_OUT_OF_SYNC",
                message: t("errors.database_error"),
                messageKey: "errors.database_error",
                ...(includeNullData ? { data: null } : {}),
            });
        }
        return res.status(500).json({
            success: false,
            ...(isInvoicePaymentRequest ? { code: "PAYMENT_PROCESSING_FAILED" } : {}),
            message: t("errors.database_error"),
            messageKey: "errors.database_error",
            ...(includeNullData ? { data: null } : {}),
        });
    }

    const status = Number.isInteger(err?.status) ? err.status : 500;
    const messageKey = typeof err?.messageKey === "string" && /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(err.messageKey)
        ? err.messageKey
        : status === 401
            ? "errors.unauthorized"
            : status === 403
                ? "errors.forbidden"
                : status === 404
                    ? "errors.not_found"
                    : status >= 500
                        ? "errors.server_error"
                        : "errors.request_failed";
    const safeBillingMessage = isBillingRequest && status < 500 && typeof err?.code === "string"
        ? stringField(err?.message)
        : undefined;
    const safeWalletMessage = isWalletRequest
        && typeof err?.code === "string"
        && typeof err?.message === "string"
        && (status < 500 || status === 503)
        ? t(messageKey, err.message)
        : undefined;
    const safeReferralMessage = typeof err?.code === "string"
        && /^(REFERRAL_|CAMPAIGN_)/.test(err.code)
        && status < 500
        ? t(messageKey, stringField(err?.message))
        : undefined;

    res.status(status).json({
        success: false,
        ...(status === 403 ? { statusCode: 403 } : {}),
        ...(err?.code
            ? { code: err.code }
            : isInvoicePaymentRequest && status >= 500
                ? { code: "PAYMENT_PROCESSING_FAILED" }
                : {}),
        message: safeBillingMessage ?? safeWalletMessage ?? safeReferralMessage ?? t(messageKey),
        messageKey,
        ...(includeNullData ? { data: null } : {}),
    });
};