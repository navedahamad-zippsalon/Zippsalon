const test = require("node:test");
const assert = require("node:assert/strict");

const {
  findAvailablePublicStaff,
  generateWorkingTimeSlots,
} = require("../dist/modules/direct-booking/public-booking-scheduling");

test("working-hour slot generation applies configurable intervals and full service duration", () => {
  const halfHourSlots = generateWorkingTimeSlots("09:00", "20:00", 30, 30);
  assert.equal(halfHourSlots.length, 22);
  assert.deepEqual(halfHourSlots[0], { start: "09:00", end: "09:30" });
  assert.deepEqual(halfHourSlots.at(-1), { start: "19:30", end: "20:00" });

  const hourSlots = generateWorkingTimeSlots("09:00", "20:00", 60, 30);
  assert.deepEqual(hourSlots[0], { start: "09:00", end: "10:00" });
  assert.deepEqual(hourSlots.at(-1), { start: "19:00", end: "20:00" });

  const twoHourSlots = generateWorkingTimeSlots("09:00", "20:00", 120, 30);
  assert.ok(twoHourSlots.some(({ start }) => start === "18:00"));
  assert.ok(!twoHourSlots.some(({ start }) => start === "18:30"));
  const combinedServiceSlots = generateWorkingTimeSlots("09:00", "20:00", 135, 30);
  assert.ok(combinedServiceSlots.some(({ start, end }) => start === "17:30" && end === "19:45"));
  assert.ok(!combinedServiceSlots.some(({ start }) => start === "18:00"));
  assert.equal(generateWorkingTimeSlots("10:00", "10:30", 60, 30).length, 0);
});

test("public booking chooses an available staff member qualified for every selected service", () => {
  const candidates = [
    {
      id: "busy-staff",
      staffProfile: {
        serviceAssignments: [{ serviceId: "service-a" }, { serviceId: "service-b" }],
        workingSchedule: { workingDays: ["MONDAY"], weeklyOffDays: [] },
      },
    },
    {
      id: "partial-assignment",
      staffProfile: {
        serviceAssignments: [{ serviceId: "service-a" }],
        workingSchedule: { workingDays: ["MONDAY"], weeklyOffDays: [] },
      },
    },
    {
      id: "available-staff",
      staffProfile: {
        serviceAssignments: [{ serviceId: "service-a" }, { serviceId: "service-b" }],
        workingSchedule: { workingDays: ["MONDAY"], weeklyOffDays: [] },
      },
    },
  ];
  const start = new Date("2026-12-07T04:30:00.000Z");
  const end = new Date("2026-12-07T05:30:00.000Z");
  const bookings = [{
    staffId: "busy-staff",
    status: "CONFIRMED",
    bookingDate: new Date("2026-12-07T04:30:00.000Z"),
    services: [{ service: { baseDuration: 60 } }],
  }];

  assert.equal(
    findAvailablePublicStaff(candidates, ["service-a", "service-b"], "monday", start, end, bookings, "10:00", "11:00")?.id,
    "available-staff",
  );
});

test("only confirmed and in-progress bookings reserve a staff member's time", () => {
  const staff = {
    id: "staff",
    isActive: true,
    staffProfile: {
      employmentStatus: "ACTIVE",
      serviceAssignments: [{ serviceId: "service-a" }],
      workingSchedule: { workingDays: ["MONDAY"], weeklyOffDays: [] },
    },
  };
  const start = new Date("2026-12-07T04:30:00.000Z");
  const end = new Date("2026-12-07T05:00:00.000Z");
  const booking = (status, staffId = "staff") => ({
    id: `booking-${status}`,
    staffId,
    status,
    bookingDate: start,
    services: [{ service: { baseDuration: 30 } }],
  });
  const availableFor = (status, staffId) => findAvailablePublicStaff(
    [staff],
    ["service-a"],
    "MONDAY",
    start,
    end,
    [booking(status, staffId)],
    "10:00",
    "10:30",
  );

  assert.equal(availableFor("PENDING"), staff);
  assert.equal(availableFor("DONE"), staff);
  assert.equal(availableFor("CANCELLED"), staff);
  assert.equal(availableFor("NO_SHOW"), staff);
  assert.equal(availableFor("CONFIRMED"), undefined);
  assert.equal(availableFor("CHECKED_IN"), undefined);
  assert.equal(availableFor("CONFIRMED", "another-staff"), staff);
});

test("public booking does not offer staff with an inactive or unavailable schedule", () => {
  const candidates = [
    { id: "inactive", staffProfile: { workingSchedule: { isActive: false } } },
    { id: "unavailable", staffProfile: { workingSchedule: { appointmentAvailability: false } } },
  ];

  assert.equal(
    findAvailablePublicStaff(
      candidates,
      ["service-a"],
      "monday",
      new Date("2026-12-07T04:30:00.000Z"),
      new Date("2026-12-07T05:00:00.000Z"),
      [],
      "10:00",
      "10:30",
    ),
    undefined,
  );
});

test("public booking checks staff leave status, daily limits, and quantity-aware overlaps", () => {
  const start = new Date("2026-12-07T04:30:00.000Z");
  const end = new Date("2026-12-07T05:30:00.000Z");
  const dayStart = new Date("2026-12-06T18:30:00.000Z");
  const dayEnd = new Date("2026-12-07T18:30:00.000Z");
  const staff = [{
    id: "staff",
    staffProfile: {
      employmentStatus: "ACTIVE",
      workingSchedule: { maximumDailyBookings: 1 },
    },
  }];
  const booking = {
    staffId: "staff",
    bookingDate: new Date("2026-12-07T04:45:00.000Z"),
    services: [{ service: { baseDuration: 30 }, quantity: 2 }],
  };

  assert.equal(findAvailablePublicStaff(staff, ["service"], "MONDAY", start, end, [booking], "10:00", "11:00"), undefined);
  assert.equal(
    findAvailablePublicStaff(staff, ["service"], "MONDAY", start, end, [booking], "10:00", "11:00", dayStart, dayEnd),
    undefined,
  );
  assert.equal(
    findAvailablePublicStaff(
      [{ id: "on-leave", staffProfile: { employmentStatus: "ON_LEAVE" } }],
      ["service"],
      "MONDAY",
      start,
      end,
      [],
      "10:00",
      "11:00",
    ),
    undefined,
  );

  const pendingRequest = { ...booking, status: "PENDING" };
  const confirmedAppointment = { ...booking, status: "CONFIRMED", bookingDate: new Date("2026-12-07T03:30:00.000Z") };
  const laterStart = new Date("2026-12-07T05:30:00.000Z");
  const laterEnd = new Date("2026-12-07T06:00:00.000Z");
  const limitedStaff = [{
    id: "staff",
    staffProfile: { workingSchedule: { maximumDailyBookings: 1 } },
  }];
  const availableWithDailyLimit = (appointments) => findAvailablePublicStaff(
    limitedStaff,
    ["service"],
    "MONDAY",
    laterStart,
    laterEnd,
    appointments,
    "11:00",
    "11:30",
    dayStart,
    dayEnd,
  );
  assert.equal(availableWithDailyLimit([pendingRequest]), limitedStaff[0]);
  assert.equal(availableWithDailyLimit([confirmedAppointment]), undefined);
});
