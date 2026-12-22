import { env } from "../../config/env";

export const resolvePublicAssetUrl = (value?: string | null): string | null => {
    if (!value?.trim()) return null;

    try {
        const baseUrl = (env.APP_BASE_URL ?? env.APP_PUBLIC_URL).replace(/\/+$/, "");
        const url = new URL(value.trim(), `${baseUrl}/`);
        if (url.protocol !== "http:" && url.protocol !== "https:") return null;
        return url.toString();
    } catch {
        return null;
    }
};
