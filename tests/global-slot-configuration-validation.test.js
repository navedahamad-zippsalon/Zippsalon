const test = require("node:test");
const assert = require("node:assert/strict");
const { globalSlotConfigurationSchema } = require("../dist/validators/global-slot-configuration");

test("global slot configuration accepts supported partial updates", () => {
  assert.deepEqual(globalSlotConfigurationSchema.parse({
    slotIntervalMinutes: 45,
    bufferMinutes: 15,
    reservationExpiryMinutes: 20,
    realtimeEnabled: false,
  }), {
    slotIntervalMinutes: 45,
    bufferMinutes: 15,
    reservationExpiryMinutes: 20,
    realtimeEnabled: false,
  });
});

test("global slot configuration rejects unsupported or empty updates", () => {
  assert.throws(() => globalSlotConfigurationSchema.parse({ slotIntervalMinutes: 20 }));
  assert.throws(() => globalSlotConfigurationSchema.parse({ bufferMinutes: 181 }));
  assert.throws(() => globalSlotConfigurationSchema.parse({ reservationExpiryMinutes: 0 }));
  assert.throws(() => globalSlotConfigurationSchema.parse({ reservationExpiryMinutes: 1441 }));
  assert.throws(() => globalSlotConfigurationSchema.parse({}));
});
