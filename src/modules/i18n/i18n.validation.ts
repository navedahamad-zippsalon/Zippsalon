import { z } from "zod";
import { normalizeSupportedLanguage } from "./i18n.translations";

export const languagePreferenceSchema = z.object({
    language: z.preprocess(
        (language) => normalizeSupportedLanguage(language) ?? language,
        z.enum(["en", "hi", "hi-Latn"]),
    ),
});
