const test = require("node:test");
const assert = require("node:assert/strict");

const {
  BRANCH_WEEKDAYS,
  DEFAULT_BRANCH_WORKING_HOURS,
  getApplicableWorkingHoursForDay,
  getBranchHoursViolation,
  getLocalDateBounds,
  getLocalDateTimeParts,
  getLocalWeekday,
  getSalonHoursViolation,
  getWorkingHoursForDay,
  hasWorkingHoursEntry,
  hasConfiguredWorkingHours,
  localDateTimeToUtc,
  normalizeStoredBranchWorkingHours,
  normalizeWorkingTime,
  toSalonTimings,
} = require("../dist/modules/salon/branch-working-hours");
const {
  branchWorkingHourSchema,
  branchWorkingHoursUpdateSchema,
} = require("../dist/validators/branch-working-hours");

test("missing branch schedule days receive defaults without changing configured days", () => {
  assert.equal(hasConfiguredWorkingHours({}), false);
  assert.equal(hasConfiguredWorkingHours(null), false);
  assert.equal(hasConfiguredWorkingHours({ monday: { isOpen: true } }), true);
  const schedule = normalizeStoredBranchWorkingHours({
    monday: { isOpen: false, open: null, close: null },
    tuesday: { isOpen: true, open: "10:00", close: "18:00" },
  });

  assert.deepEqual(schedule.slice(0, 2), [
    { dayOfWeek: "MONDAY", isOpen: false, openTime: null, closeTime: null },
    { dayOfWeek: "TUESDAY", isOpen: true, openTime: "10:00", closeTime: "18:00" },
  ]);
  assert.deepEqual(schedule.slice(2), DEFAULT_BRANCH_WORKING_HOURS.slice(2));
  assert.deepEqual(normalizeStoredBranchWorkingHours({
    monday: { isOpen: true },
  })[0], DEFAULT_BRANCH_WORKING_HOURS[0]);
  assert.deepEqual(Object.keys(toSalonTimings(schedule)), BRANCH_WEEKDAYS.map((day) => day.toLowerCase()));
  assert.deepEqual(
    getWorkingHoursForDay([{ dayOfWeek: "MONDAY", isOpen: true, openTime: "10:00", closeTime: "18:00" }], "MONDAY", true),
    { dayOfWeek: "MONDAY", isOpen: true, openTime: "10:00", closeTime: "18:00" },
  );
  assert.deepEqual(
    getWorkingHoursForDay({ MONDAY: { isOpen: true, openTime: "10:00", closeTime: "18:00" } }, "MONDAY"),
    { dayOfWeek: "MONDAY", isOpen: true, openTime: "10:00", closeTime: "18:00" },
  );
});

test("working-hour validation accepts closed days without times and normalizes common time formats", () => {
  assert.deepEqual(
    branchWorkingHourSchema.parse({ dayOfWeek: "mon", isOpen: false }),
    { dayOfWeek: "MONDAY", isOpen: false, openTime: undefined, closeTime: undefined },
  );
  assert.equal(normalizeWorkingTime("9:30 AM"), "09:30");
  assert.equal(normalizeWorkingTime("8:15 PM"), "20:15");
  assert.equal(branchWorkingHourSchema.safeParse({
    dayOfWeek: "MONDAY", isOpen: "true", openTime: "09:00", closeTime: "20:00",
  }).success, false);
  assert.equal(branchWorkingHourSchema.safeParse({
    dayOfWeek: "MONDAY", isOpen: true, openTime: "25:90", closeTime: "20:00",
  }).success, false);
  assert.equal(branchWorkingHourSchema.safeParse({
    dayOfWeek: "MONDAY", isOpen: true, openTime: "10:00", closeTime: "09:00",
  }).success, false);
});

test("weekly updates require all weekdays exactly once", () => {
  const workingHours = DEFAULT_BRANCH_WORKING_HOURS.map((hours) => ({ ...hours }));
  assert.equal(branchWorkingHoursUpdateSchema.safeParse({ workingHours }).success, true);
  assert.equal(branchWorkingHoursUpdateSchema.safeParse({
    workingHours: workingHours.slice(1),
  }).success, false);
  assert.equal(branchWorkingHoursUpdateSchema.safeParse({
    workingHours: [...workingHours.slice(1), workingHours[1]],
  }).success, false);
});

test("branch hours inherit missing weekdays but an explicit branch closure takes precedence", () => {
  const salonTimings = {
    monday: { isOpen: true, open: "10:00", close: "18:00" },
    sunday: { isOpen: true, open: "09:00", close: "20:00" },
  };
  const branchTimings = {
    monday: { isOpen: false, open: null, close: null },
  };

  assert.equal(hasWorkingHoursEntry({}, "MONDAY"), false);
  assert.deepEqual(getApplicableWorkingHoursForDay(salonTimings, {}, "MONDAY"), {
    dayOfWeek: "MONDAY",
    isOpen: true,
    openTime: "10:00",
    closeTime: "18:00",
  });
  assert.deepEqual(getApplicableWorkingHoursForDay(salonTimings, branchTimings, "MONDAY"), {
    dayOfWeek: "MONDAY",
    isOpen: false,
    openTime: null,
    closeTime: null,
  });
  assert.deepEqual(getApplicableWorkingHoursForDay(salonTimings, branchTimings, "SUNDAY"), {
    dayOfWeek: "SUNDAY",
    isOpen: true,
    openTime: "09:00",
    closeTime: "20:00",
  });
});

test("weekly schedules are reused for future dates without shifting local weekdays", () => {
  const timings = toSalonTimings(DEFAULT_BRANCH_WORKING_HOURS.map((hours) => ({ ...hours })));
  const futureDates = [
    ["2027-01-02", "SATURDAY"],
    ["2027-03-03", "WEDNESDAY"],
  ];

  for (const [date, weekday] of futureDates) {
    assert.equal(getLocalWeekday(date, "Asia/Kolkata"), weekday);
    assert.equal(
      getWorkingHoursForDay(timings, weekday, true)?.openTime,
      "09:00",
    );
    assert.equal(
      getBranchHoursViolation(timings, localDateTimeToUtc(date, "09:00", "Asia/Kolkata"), 30, "Asia/Kolkata"),
      null,
    );
  }
});

test("branch booking windows honor the branch timezone, closed days, and visit duration", () => {
  const timings = toSalonTimings(DEFAULT_BRANCH_WORKING_HOURS.map((hours) => ({ ...hours })));
  const weekdays = [
    ["2026-01-05", "MONDAY"],
    ["2026-01-06", "TUESDAY"],
    ["2026-01-07", "WEDNESDAY"],
    ["2026-01-08", "THURSDAY"],
    ["2026-01-09", "FRIDAY"],
    ["2026-01-10", "SATURDAY"],
    ["2026-01-11", "SUNDAY"],
  ];
  weekdays.forEach(([date, weekday]) => {
    assert.equal(getLocalWeekday(date, "Asia/Kolkata"), weekday);
    assert.equal(
      getBranchHoursViolation(timings, localDateTimeToUtc(date, "09:00", "Asia/Kolkata"), 30, "Asia/Kolkata"),
      null,
    );
    assert.equal(
      getBranchHoursViolation(timings, localDateTimeToUtc(date, "19:00", "Asia/Kolkata"), 60, "Asia/Kolkata"),
      null,
    );
  });
  assert.equal(
    getBranchHoursViolation(timings, new Date("2026-01-05T03:30:00.000Z"), 60, "Asia/Kolkata"),
    null,
  );
  assert.equal(
    getBranchHoursViolation(timings, new Date("2026-01-05T03:29:00.000Z"), 60, "Asia/Kolkata"),
    "BOOKING_OUTSIDE_SALON_HOURS",
  );
  assert.equal(
    getBranchHoursViolation(timings, localDateTimeToUtc("2026-01-05", "20:00", "Asia/Kolkata"), 1, "Asia/Kolkata"),
    "BOOKING_OUTSIDE_SALON_HOURS",
  );
  assert.equal(
    getBranchHoursViolation(timings, localDateTimeToUtc("2026-01-05", "19:30", "Asia/Kolkata"), 60, "Asia/Kolkata"),
    "BOOKING_OUTSIDE_SALON_HOURS",
  );
  assert.equal(
    getBranchHoursViolation(timings, localDateTimeToUtc("2026-01-05", "08:59", "Asia/Kolkata"), 30, "Asia/Kolkata"),
    "BOOKING_OUTSIDE_SALON_HOURS",
  );

  timings.sunday.isOpen = false;
  assert.equal(
    getBranchHoursViolation(timings, new Date("2026-01-04T04:30:00.000Z"), 60, "Asia/Kolkata"),
    "SALON_CLOSED",
  );
  const otherBranchTimings = toSalonTimings(DEFAULT_BRANCH_WORKING_HOURS.map((hours) => ({ ...hours })));
  assert.equal(
    getBranchHoursViolation(otherBranchTimings, localDateTimeToUtc("2026-01-04", "10:00", "Asia/Kolkata"), 30, "Asia/Kolkata"),
    null,
  );
});

test("salon booking hours use the configured local weekday and time", () => {
  const timings = {
    saturday: { isOpen: false, open: null, close: null },
    sunday: { isOpen: true, open: "00:00", close: "02:00" },
  };

  assert.equal(
    getSalonHoursViolation(timings, new Date("2026-01-03T19:30:00.000Z"), 30, "Asia/Kolkata"),
    null,
  );
  assert.equal(
    getSalonHoursViolation(timings, new Date("2026-01-03T19:30:00.000Z"), 30, "UTC"),
    "SALON_CLOSED",
  );
  assert.equal(
    localDateTimeToUtc("2026-01-05", "09:00", "Asia/Kolkata").toISOString(),
    "2026-01-05T03:30:00.000Z",
  );
  assert.deepEqual(getLocalDateTimeParts(new Date("2026-01-05T03:30:00.000Z"), "Asia/Kolkata"), {
    date: "2026-01-05",
    weekday: "MONDAY",
    time: "09:00",
  });
  const { start, end } = getLocalDateBounds("2026-01-05", "Asia/Kolkata");
  assert.equal(end.getTime() - start.getTime(), 24 * 60 * 60_000);
  assert.equal(
    getSalonHoursViolation({}, new Date("2026-01-05T03:30:00.000Z"), 30, "Asia/Kolkata"),
    "WORKING_HOURS_NOT_CONFIGURED",
  );
  assert.equal(
    getBranchHoursViolation({}, new Date("2026-01-05T03:30:00.000Z"), 30, "Asia/Kolkata"),
    "WORKING_HOURS_NOT_CONFIGURED",
  );
  assert.equal(
    getSalonHoursViolation(
      { MONDAY: { isOpen: true, openTime: "09:00", closeTime: "20:00" } },
      localDateTimeToUtc("2026-01-05", "10:00", "Asia/Kolkata"),
      30,
      "Asia/Kolkata",
    ),
    null,
  );
  assert.equal(
    getSalonHoursViolation(
      { tuesday: { isOpen: true, open: "09:00", close: "20:00" } },
      localDateTimeToUtc("2026-01-05", "10:00", "Asia/Kolkata"),
      30,
      "Asia/Kolkata",
    ),
    "WORKING_HOURS_NOT_CONFIGURED",
  );
});

test("salon-form weekday settings take precedence over legacy lowercase keys", () => {
  const timings = {
    monday: { isOpen: true, open: "09:00", close: "21:00" },
    Monday: { isOpen: true, open: "09:00", close: "22:00" },
  };
  const bookingDate = localDateTimeToUtc("2026-01-05", "21:30", "Asia/Kolkata");

  assert.deepEqual(getWorkingHoursForDay(timings, "MONDAY"), {
    dayOfWeek: "MONDAY",
    isOpen: true,
    openTime: "09:00",
    closeTime: "22:00",
  });
  assert.equal(getSalonHoursViolation(timings, bookingDate, 30, "Asia/Kolkata"), null);
});
