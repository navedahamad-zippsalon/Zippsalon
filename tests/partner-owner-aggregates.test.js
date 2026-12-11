const test = require("node:test");
const assert = require("node:assert/strict");
const { StaffAvailabilityStatus } = require("@prisma/client");
const {
  resolvePartnerStaffLiveStatus,
  mapPartnerOwnerPeriod,
  calculateRevenueDelta,
  aggregateCompletedServices,
} = require("../dist/modules/partner-owner/partner-owner.service");
const {
  partnerOwnerAggregateQuerySchema,
} = require("../dist/modules/partner-owner/partner-owner.validation");
const { resolveDashboardDateRange } = require("../dist/modules/dashboard/dashboard.service");
const { getLocalDateTimeParts } = require("../dist/modules/salon/branch-working-hours");
const partnerOwnerRoutes = require("../dist/modules/partner-owner/partner-owner.routes").default;

const activeStaff = {
  employmentStatus: "ACTIVE",
  isWeekOff: false,
  attendanceStatus: "PRESENT",
  checkInTime: new Date("2026-12-11T08:00:00.000Z"),
  checkOutTime: null,
  hasActiveService: false,
  isActive: true,
  userIsActive: true,
  availabilityStatus: StaffAvailabilityStatus.ACTIVE,
  hasSchedule: true,
  shiftStartTime: "09:00",
  currentLocalTime: "12:00",
};

test("owner team live status follows approved leave, weekly-off, and scheduled attendance precedence", () => {
  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    isOnLeave: true,
    isWeekOff: true,
    attendanceStatus: "ABSENT",
  }), "ON_LEAVE");

  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    isWeekOff: true,
    attendanceStatus: "ABSENT",
    checkInTime: null,
  }), "WEEK_OFF");

  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    attendanceStatus: "ABSENT",
    checkInTime: null,
  }), "ABSENT");

  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    currentLocalTime: "08:59",
    attendanceStatus: "ABSENT",
    checkInTime: null,
  }), "NOT_CLOCKED_IN");

  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    currentLocalTime: "08:59",
    attendanceStatus: null,
    checkInTime: null,
  }), "NOT_CLOCKED_IN");
});

test("owner team live status prioritizes clock state, service, inactive, then free", () => {
  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    isActive: false,
  }), "INACTIVE");

  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    checkOutTime: new Date("2026-12-11T16:00:00.000Z"),
    hasActiveService: true,
  }), "CLOCKED_OUT");

  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    hasActiveService: true,
    availabilityStatus: StaffAvailabilityStatus.INACTIVE,
  }), "IN_SERVICE");

  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    availabilityStatus: StaffAvailabilityStatus.BUSY,
  }), "IN_SERVICE");

  assert.equal(resolvePartnerStaffLiveStatus({
    ...activeStaff,
    availabilityStatus: StaffAvailabilityStatus.INACTIVE,
  }), "INACTIVE");

  assert.equal(resolvePartnerStaffLiveStatus(activeStaff), "FREE");
});

test("owner aggregate query accepts only day, week, month and branch scope", () => {
  for (const period of ["day", "week", "month"]) {
    assert.equal(partnerOwnerAggregateQuerySchema.safeParse({ period, branchId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }).success, true);
  }
  assert.equal(partnerOwnerAggregateQuerySchema.safeParse({ period: "today" }).success, false);
  assert.equal(partnerOwnerAggregateQuerySchema.safeParse({ period: "custom" }).success, false);
  assert.equal(mapPartnerOwnerPeriod("day"), "today");
  assert.equal(mapPartnerOwnerPeriod("week"), "week");
  assert.equal(mapPartnerOwnerPeriod("month"), "month");
});

test("owner aggregate day period resolves with business timezone semantics", () => {
  const timezone = process.env.APP_TIMEZONE || "Asia/Kolkata";
  const range = resolveDashboardDateRange({
    period: "today",
  });
  assert.equal(getLocalDateTimeParts(range.start, timezone).date, getLocalDateTimeParts(new Date(), timezone).date);
  assert.equal(getLocalDateTimeParts(range.end, timezone).date, getLocalDateTimeParts(new Date(), timezone).date);
});

test("owner earnings service aggregates completed quantities, customers, and service revenue", () => {
  const result = aggregateCompletedServices([
    {
      serviceId: "service-a",
      comboId: null,
      name: "Cut",
      price: 25,
      quantity: 2,
      staffId: "staff-a",
      bookingId: "booking-a",
      booking: { id: "booking-a", customerId: "customer-a", staffId: "staff-a" },
      staff: { user: { firstName: "Rae", lastName: "Lee" } },
      service: { name: "Cut" },
    },
    {
      serviceId: "service-a",
      comboId: null,
      name: "Cut",
      price: 25,
      quantity: 1,
      staffId: "staff-a",
      bookingId: "booking-b",
      booking: { id: "booking-b", customerId: "customer-a", staffId: "staff-a" },
      staff: { user: { firstName: "Rae", lastName: "Lee" } },
      service: { name: "Cut" },
    },
  ]);
  assert.equal(result.completedServices, 3);
  assert.equal(result.completedCustomers, 1);
  assert.equal(result.completedBookings, 2);
  assert.deepEqual(result.topServices[0], {
    serviceId: "service-a",
    name: "Cut",
    count: 3,
    revenue: 75,
  });
  assert.deepEqual(result.staffPerformance[0], {
    staffId: "staff-a",
    staffName: "Rae Lee",
    completedServices: 3,
    revenue: 75,
  });
  assert.equal(calculateRevenueDelta(120, 95), 25);
});

test("partner owner router registers only the requested aggregate endpoints", () => {
  const paths = partnerOwnerRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => layer.route.path)
    .sort();
  assert.deepEqual(paths, ["/earnings", "/home", "/team"]);
});
