const test = require("node:test");
const assert = require("node:assert/strict");

const {
  staffInvitationCreateSchema,
  staffInvitationDraftSchema,
  staffApplicationListSchema,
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

test("staff onboarding drafts accept blank optional fields from the form", () => {
  const parsed = staffInvitationDraftSchema.parse({
    personal: {
      firstName: "Rahul",
      lastName: "",
      phone: "9876543210",
      email: "",
      gender: "",
      dateOfBirth: "",
    },
    employment: { designation: "", employmentStatus: "ACTIVE" },
    professional: {
      skills: [],
      serviceIds: [],
      serviceCategoryIds: [],
      certifications: [],
      languagesKnown: [],
    },
    bankDetails: {},
    salary: {},
    commission: { enabled: false, rules: [] },
    schedule: {
      workingDays: [],
      weeklyOffDays: [],
      leaveEligibility: true,
      appointmentAvailability: true,
      isActive: true,
    },
    documents: [],
    access: { requestAccountAccess: false },
    completed: ["personal"],
  });

  assert.equal(parsed.personal.gender, undefined);
  assert.equal(parsed.personal.dateOfBirth, undefined);
  assert.equal(parsed.personal.email, undefined);
  assert.deepEqual(parsed.completed, ["personal"]);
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

test("staff onboarding submission ignores unconfigured optional salary and disabled commission sections", () => {
  const parsed = staffOnboardingSubmitSchema.parse({
    personal: { firstName: "Rahul", phone: "9876543210", email: "" },
    employment: { joiningDate: "2026-11-25" },
    professional: {
      skills: [],
      serviceIds: [],
      serviceCategoryIds: [],
      certifications: [],
      languagesKnown: [],
    },
    bankDetails: {},
    salary: {},
    commission: { enabled: false, rules: [] },
    schedule: {
      workingDays: [],
      weeklyOffDays: [],
      leaveEligibility: true,
      appointmentAvailability: true,
      isActive: true,
    },
    documents: [],
    access: { requestAccountAccess: false },
  });

  assert.equal(parsed.personal.email, undefined);
  assert.equal(parsed.salary, undefined);
  assert.equal(parsed.commission, undefined);
});

test("staff onboarding submission still validates configured salary and enabled commission", () => {
  const base = {
    personal: { firstName: "Rahul", phone: "9876543210" },
    employment: { joiningDate: "2026-11-25" },
  };
  assert.throws(() => staffOnboardingSubmitSchema.parse({ ...base, salary: { basicSalary: 5000 } }));
  assert.throws(() => staffOnboardingSubmitSchema.parse({ ...base, commission: { enabled: true } }));
});

test("staff application date filters accept an ordered range and reject reversed dates", () => {
  const parsed = staffApplicationListSchema.parse({ dateFrom: "2026-11-01", dateTo: "2026-11-30" });
  assert.equal(parsed.dateFrom, "2026-11-01");
  assert.throws(() => staffApplicationListSchema.parse({ dateFrom: "2026-11-30", dateTo: "2026-11-01" }));
});
