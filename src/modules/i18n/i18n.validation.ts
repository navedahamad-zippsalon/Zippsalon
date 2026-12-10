import { z } from "zod";

export const languagePreferenceSchema = z.object({
    language: z.preprocess(
        (language) => language === "hi-en" ? "hi-Latn" : language,
        z.enum(["en", "hi", "hi-Latn"]),
    ),
});
