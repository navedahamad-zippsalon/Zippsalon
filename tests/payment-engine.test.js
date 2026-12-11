const test = require("node:test");
const assert = require("node:assert/strict");

const { rupeesToMinor, paymentService } = require("../dist/modules/payments/payment.service");
const { paymentWebhookService } = require("../dist/modules/payments/payment-webhook.service");

test("payment amounts convert to integer paise and reject sub-paise values", () => {
  assert.equal(rupeesToMinor(150.25), 15025);
  assert.throws(() => rupeesToMinor(0.99), (error) => error.code === "INVALID_PAYMENT_AMOUNT");
  assert.throws(() => rupeesToMinor(10.001), (error) => error.code === "INVALID_PAYMENT_AMOUNT");
});

test("webhook signatures use constant-length timing-safe lowercase hex verification", () => {
  const crypto = require("crypto");
  const secret = "test-webhook-secret";
  const rawBody = Buffer.from('{"event":"payment.captured"}');
  const signature = crypto.createHmac("sha256", secret).update(rawBody).digest("hex").toUpperCase();
  assert.equal(paymentWebhookService.verifySignature(rawBody, signature, secret), true);
  assert.equal(paymentWebhookService.verifySignature(rawBody, "bad", secret), false);
});

test("payment service exposes stored account and idempotent verification primitives", () => {
  assert.equal(typeof paymentService.verifyCheckout, "function");
  assert.equal(typeof paymentService.completePayment, "function");
  assert.equal(typeof paymentService.refund, "function");
  assert.equal(typeof paymentService.resolvePaymentAccount, "function");
});
