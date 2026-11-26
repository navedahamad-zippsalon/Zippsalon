const test = require("node:test");
const assert = require("node:assert/strict");

const {
  staffInvitationCreateSchema,
  staffInvitationDraftSchema,
  staffOnboardingSubmitSchema,
} = require("../dist/validators/staff-onboarding");

test("staff invitations accept optional prefill fields and configurable expiry", () => {
  const parsed = staffInvitationCreateSchema.parse({
    staffName: "Rahul Sharma",
    email: "rahul@example.com",
    phone: "9876543210",
    branchId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
    designation: "Hair Stylist",
    expiresInHours: 72,
  });
  assert.equal(parsed.staffName, "Rahul Sharma");
  assert.equal(parsed.expiresInHours, 72);
});

test("staff onboarding draft allows all eight sections to be incomplete", () => {
  const parsed = staffInvitationDraftSchema.parse({
    personal: { firstName: "Rahul", phone: "9876543210" },
    employment: { joiningDate: "2026-11-25" },
    completed: ["personal", "employment"],
  });
  assert.deepEqual(parsed.completed, ["personal", "employment"]);
});

test("staff onboarding submission requires personal phone and employment joining date", () => {
  assert.throws(() => staffOnboardingSubmitSchema.parse({
    personal: { firstName: "Rahul" },
    employment: {},
  }));

  const parsed = staffOnboardingSubmitSchema.parse({
    personal: { firstName: "Rahul", phone: "9876543210" },
    employment: { joiningDate: "2026-11-25" },
  });
  assert.equal(parsed.personal.phone, "9876543210");
});
