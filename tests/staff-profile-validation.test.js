const test = require("node:test");
const assert = require("node:assert/strict");

const {
  addStaffSchema,
  staffCommissionSchema,
  staffAvailabilityUpdateSchema,
  staffDashboardQuerySchema,
  staffScheduleSchema,
} = require("../dist/validators/staff");

const legacyStaff = {
  salonId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
  user: {
    firstName: "Ravi",
    email: "ravi@example.test",
    phone: "12345",
  },
};

test("legacy staff creation payload remains accepted", () => {
  assert.equal(addStaffSchema.safeParse(legacyStaff).success, true);
});

test("complete staff profiles require last name, valid mobile, and joining date", () => {
  const complete = {
    ...legacyStaff,
    user: { ...legacyStaff.user, lastName: "Kumar", phone: "9876543210" },
    profile: { employment: { joiningDate: "2026-01-15" } },
  };

  assert.equal(addStaffSchema.safeParse(complete).success, true);
  assert.equal(addStaffSchema.safeParse({
    ...complete,
    user: { ...complete.user, lastName: undefined },
  }).success, false);
  assert.equal(addStaffSchema.safeParse({
    ...complete,
    user: { ...complete.user, phone: "not-a-phone" },
  }).success, false);
  assert.equal(addStaffSchema.safeParse({
    ...complete,
    profile: { employment: {} },
  }).success, false);
  assert.equal(addStaffSchema.safeParse({
    ...complete,
    profile: { employment: { joiningDate: "not-a-date" } },
  }).success, false);
});

test("commission and schedule validators reject out-of-range values", () => {
  assert.equal(staffCommissionSchema.safeParse({
    enabled: true,
    commissionType: "PERCENTAGE",
    defaultCommissionPercent: 101,
    effectiveDate: "2026-01-01",
  }).success, false);
  assert.equal(staffScheduleSchema.safeParse({ shiftStartTime: "25:00" }).success, false);
});

test("live availability accepts supported states and dashboard branch selection", () => {
  for (const status of ["ACTIVE", "INACTIVE", "BUSY", "OFFLINE"]) {
    assert.equal(staffAvailabilityUpdateSchema.safeParse({ status }).success, true);
  }
  assert.equal(staffAvailabilityUpdateSchema.safeParse({ status: "ABSENT" }).success, false);
  assert.equal(staffDashboardQuerySchema.safeParse({
    branchId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
  }).success, true);
  assert.deepEqual(staffDashboardQuerySchema.parse({
    branchId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
    staffId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
  }), { branchId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8" });
});
