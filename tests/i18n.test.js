const test = require("node:test");
const assert = require("node:assert/strict");
const { z } = require("zod");
const {
  addMenuTranslations,
  languageFromDatabase,
  languageToDatabase,
  normalizeSupportedLanguage,
  getMissingTranslations,
  getTranslationReport,
  getTranslationCoverage,
  menuTranslationKey,
  translate,
  translationService,
  createTranslator,
} = require("../dist/modules/i18n/i18n.translations");
const { errorHandler } = require("../dist/common/middleware/error.middleware");
const {
  applyRequestLanguage,
  languageMiddleware,
} = require("../dist/modules/i18n/i18n.middleware");
const { languagePreferenceSchema } = require("../dist/modules/i18n/i18n.validation");

test("supported language values round-trip through the database enum", () => {
  assert.equal(languageToDatabase("hi-Latn"), "hi_en");
  assert.equal(languageFromDatabase("hi_en"), "hi-Latn");
  assert.equal(normalizeSupportedLanguage("HI-Latn-IN"), "hi-Latn");
  assert.equal(normalizeSupportedLanguage("hi-en"), "hi-Latn");
  assert.equal(languagePreferenceSchema.parse({ language: "hi-Latn" }).language, "hi-Latn");
  assert.equal(languagePreferenceSchema.parse({ language: "hi-en" }).language, "hi-Latn");
  assert.equal(languageFromDatabase("unknown"), "en");
});

test("translation fallback uses the selected catalog, English, the supplied label, then a safe message", () => {
  assert.equal(translate("hi", "navigation.dashboard"), "डैशबोर्ड");
  assert.equal(translate("hi-Latn", "common.no_data"), "Abhi koi data available nahi hai.");
  assert.equal(translate("hi", "navigation.custom_menu", "Custom menu"), "Custom menu");
  assert.equal(translate("hi", "navigation.custom_menu"), "Translation unavailable");
});

test("menu metadata keeps its original label and adds translated labels recursively", () => {
  const menu = addMenuTranslations({
    label: "Payment & Wallet",
    children: [{ label: "Payment Overview" }, { label: "Billing" }],
  }, "hi");
  assert.equal(menu.label, "Payment & Wallet");
  assert.equal(menu.key, "payment_wallet");
  assert.equal(menu.localizedLabel, "भुगतान और वॉलेट");
  assert.equal(menu.children[0].translationKey, "navigation.payment_overview");
  assert.equal(menu.children[1].localizedLabel, "बिलिंग");
  assert.equal(menuTranslationKey("Payment & Wallet"), "navigation.payment_wallet");
});

test("request language precedence is explicit, saved preference, cookie, Accept-Language", () => {
  const req = {
    headers: { "x-language": "hi-Latn", cookie: "language=hi", "accept-language": "en" },
    query: {},
  };
  applyRequestLanguage(req, "hi");
  assert.equal(req.language, "hi-Latn");

  req.headers["x-language"] = undefined;
  applyRequestLanguage(req, "hi");
  assert.equal(req.language, "hi");

  const cookieRequest = { headers: { cookie: "language=hi", "accept-language": "en" }, query: {} };
  applyRequestLanguage(cookieRequest, "en");
  assert.equal(cookieRequest.language, "en");

  const guestRequest = { headers: { cookie: "language=hi", "accept-language": "en" }, query: {} };
  applyRequestLanguage(guestRequest);
  assert.equal(guestRequest.language, "hi");
});

test("Accept-Language regions resolve to supported base languages", () => {
  const req = { headers: { "accept-language": "hi-IN, en;q=0.8" }, query: {} };
  applyRequestLanguage(req);
  assert.equal(req.language, "hi");

  const hinglishRequest = { headers: { "accept-language": "hi-Latn-IN, en;q=0.8" }, query: {} };
  applyRequestLanguage(hinglishRequest);
  assert.equal(hinglishRequest.language, "hi-Latn");
});

test("unsupported explicit request languages fall back to English", () => {
  const req = { headers: { "x-language": "fr" }, query: {} };
  let responseStatus;
  let responseBody;
  const res = {
    status(code) {
      responseStatus = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };
  let calledNext = false;
  languageMiddleware(req, res, () => { calledNext = true; });
  assert.equal(responseStatus, undefined);
  assert.equal(responseBody, undefined);
  assert.equal(calledNext, true);
  assert.equal(req.language, "en");

  const requestWithSavedPreference = { headers: { "x-language": "fr" }, query: {} };
  applyRequestLanguage(requestWithSavedPreference, "hi-Latn");
  assert.equal(requestWithSavedPreference.language, "en");
});

test("translation catalogs include all keys in all languages and report full coverage", () => {
  assert.deepEqual(getMissingTranslations(), { en: [], hi: [], "hi-Latn": [] });
  assert.deepEqual(getTranslationCoverage(), { en: 100, hi: 100, "hi-Latn": 100 });
  const report = getTranslationReport();
  assert.ok(report.totalKeys > 100);
  for (const language of ["en", "hi", "hi-Latn"]) {
    assert.equal(report.languages[language].translated, report.totalKeys);
    assert.equal(report.languages[language].coverage, 100);
  }
});

test("translation interpolation preserves provided values and localizes Hinglish", () => {
  assert.equal(
    translationService.translate("customer.deleted_successfully", "hi-Latn", { name: "Aarav" }),
    "Customer Aarav successfully delete ho gaya hai.",
  );
  assert.equal(
    translationService.translate("validation.min_length", "hi-Latn", { field: "Name", min: 4 }),
    "Name mein kam se kam 4 characters hone chahiye.",
  );
  assert.equal(
    translationService.translatePlural("customer.found", 1, "hi-Latn"),
    "1 customer mila.",
  );
  assert.equal(
    translationService.translatePlural("customer.found", 5, "hi-Latn"),
    "5 customers mile.",
  );
});

test("missing translations fall back to English or the supplied display label", () => {
  assert.equal(translate("hi-Latn", "example.missing_paragraph", "English fallback text"), "English fallback text");
  const menu = addMenuTranslations({ label: "Untranslated label" }, "hi-Latn");
  assert.equal(menu.localizedLabel, "Untranslated label");
  assert.deepEqual(getMissingTranslations(), { en: [], hi: [], "hi-Latn": [] });
  assert.deepEqual(getTranslationReport().runtimeMissing["hi-Latn"], [
    "example.missing_paragraph",
    "navigation.untranslated_label",
  ]);
});

test("language resolution normalizes casing and keeps Hinglish distinct from English", () => {
  const hinglish = { headers: { "x-language": "HI-LATN", "accept-language": "en" }, query: {} };
  applyRequestLanguage(hinglish);
  assert.equal(hinglish.language, "hi-Latn");
  assert.equal(hinglish.t("errors.invalid_credentials"), "Login details sahi nahi hain.");
});

test("API error and validation payloads use localized messages and stable message keys", () => {
  const request = {
    language: "hi-Latn",
    t: createTranslator("hi-Latn"),
    path: "/api/v1/example",
    method: "POST",
  };
  const response = {
    statusCode: undefined,
    body: undefined,
    getHeader() { return "test-request"; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  errorHandler({ status: 401 }, request, response, () => {});
  assert.equal(response.statusCode, 401);
  assert.equal(response.body.messageKey, "errors.unauthorized");
  assert.equal(response.body.message, "Aapko authorize nahi kiya gaya.");

  const invalidInput = z.object({ email: z.string().email() }).safeParse({ email: "not-an-email" });
  errorHandler(invalidInput.error, request, response, () => {});
  assert.equal(response.statusCode, 400);
  assert.equal(response.body.errors[0].messageKey, "validation.invalid_email");
  assert.equal(response.body.errors[0].message, "Email address sahi nahi hai.");
});

test("unexpected invoice payment failures expose a stable code", () => {
  const request = {
    language: "en",
    t: createTranslator("en"),
    originalUrl: "/api/v1/billing/invoices/invoice-id/payments",
    path: "/api/v1/billing/invoices/invoice-id/payments",
    method: "POST",
    params: { id: "invoice-id" },
    query: {},
    body: { method: "CASH" },
    user: { userId: "vendor-id", roles: ["VENDOR"], salonId: "salon-id" },
  };
  const response = {
    statusCode: undefined,
    body: undefined,
    getHeader() { return "payment-request"; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  errorHandler(new Error("payment database failure"), request, response, () => {});

  assert.equal(response.statusCode, 500);
  assert.equal(response.body.code, "PAYMENT_PROCESSING_FAILED");

  errorHandler({
    status: 422,
    code: "PAYMENT_EXCEEDS_BALANCE",
    message: "Payment amount exceeds the remaining balance.",
  }, request, response, () => {});
  assert.equal(response.statusCode, 422);
  assert.equal(response.body.message, "Payment amount exceeds the remaining balance.");

  errorHandler({
    status: 500,
    code: "PAYMENT_PROCESSING_FAILED",
    message: "internal database details",
  }, request, response, () => {});
  assert.equal(response.statusCode, 500);
  assert.notEqual(response.body.message, "internal database details");
});
