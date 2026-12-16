import { NextFunction, Request, Response } from "express";
import {
    createTranslator,
    normalizeSupportedLanguage,
    SupportedLanguage,
    translateKnownMessage,
    TranslationVariables,
} from "./i18n.translations";

declare global {
    namespace Express {
        interface Request {
            language?: SupportedLanguage;
            explicitLanguage?: SupportedLanguage;
            t?: (key: string, fallback?: string, variables?: TranslationVariables) => string;
        }
    }
}

const queryLanguage = (req: Request): unknown =>
    typeof req.query.language === "string"
        ? req.query.language
        : typeof req.query.lang === "string"
            ? req.query.lang
            : typeof req.query.locale === "string"
                ? req.query.locale
                : undefined;

const cookieLanguage = (req: Request): unknown => {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return undefined;
    const languageCookie = cookieHeader.split(";").map((cookie) => cookie.trim())
        .find((cookie) => cookie.startsWith("language="));
    if (!languageCookie) return undefined;
    const value = languageCookie.slice("language=".length);
    try {
        return decodeURIComponent(value);
    } catch {
        return undefined;
    }
};

const acceptedLanguage = (req: Request): SupportedLanguage | undefined => {
    const header = req.headers["accept-language"];
    if (typeof header !== "string") return undefined;
    const preferences = header.split(",").map((entry) => {
        const [tag, quality = "q=1"] = entry.trim().split(";");
        const parsedQuality = Number(quality.trim().replace(/^q=/, ""));
        return { tag: tag.trim().toLowerCase(), quality: Number.isFinite(parsedQuality) ? parsedQuality : 0 };
    }).filter(({ quality }) => quality > 0).sort((left, right) => right.quality - left.quality);

    for (const { tag } of preferences) {
        const language = normalizeSupportedLanguage(tag);
        if (language) return language;
    }
    return undefined;
};

const explicitRequestLanguage = (req: Request): unknown =>
    req.headers["x-language"] ?? queryLanguage(req);

const normalizeLanguage = (language: unknown): SupportedLanguage | undefined => {
    return normalizeSupportedLanguage(language);
};

export const applyRequestLanguage = (
    req: Request,
    preferredLanguage?: string | null,
): void => {
    const requestedLanguage = req.explicitLanguage ?? explicitRequestLanguage(req);
    const explicit = normalizeLanguage(requestedLanguage);
    const invalidExplicit = requestedLanguage !== undefined && explicit === undefined;
    const cookie = cookieLanguage(req);
    const resolved = explicit
        ?? (invalidExplicit ? "en" : undefined)
        ?? acceptedLanguage(req)
        ?? normalizeLanguage(preferredLanguage)
        ?? normalizeLanguage(cookie)
        ?? "en";
    req.language = resolved;
    req.t = createTranslator(resolved);
};

export const languageMiddleware = (req: Request, _res: Response, next: NextFunction): void => {
    const explicit = explicitRequestLanguage(req);
    req.explicitLanguage = normalizeLanguage(explicit);
    applyRequestLanguage(req);
    next();
};

const localizeMessage = (
    value: Record<string, unknown>,
    translate: NonNullable<Request["t"]>,
    language: SupportedLanguage,
): Record<string, unknown> => {
    if (typeof value.message !== "string") return value;
    if (typeof value.messageKey !== "string") {
        const translatedMessage = translateKnownMessage(language, value.message);
        return translatedMessage ? { ...value, message: translatedMessage } : value;
    }
    const variables = value.messageVariables;
    return {
        ...value,
        message: translate(
            value.messageKey,
            value.message,
            variables && typeof variables === "object" && !Array.isArray(variables)
                ? variables as TranslationVariables
                : undefined,
        ),
    };
};

export const localizeApiResponse = (
    body: unknown,
    translate?: Request["t"],
    language: SupportedLanguage = "en",
): unknown => {
    if (!translate || !body || typeof body !== "object" || Array.isArray(body)) return body;
    const response = localizeMessage(body as Record<string, unknown>, translate, language);
    if (!Array.isArray(response.errors)) return response;
    return {
        ...response,
        errors: response.errors.map((error) =>
            error && typeof error === "object" && !Array.isArray(error)
                ? localizeMessage(error as Record<string, unknown>, translate, language)
                : error,
        ),
    };
};

export const translationResponseMiddleware = (
    req: Request,
    res: Response,
    next: NextFunction,
): void => {
    const json = res.json.bind(res);
    res.json = ((body: unknown) => json(localizeApiResponse(body, req.t, req.language))) as typeof res.json;
    next();
};
