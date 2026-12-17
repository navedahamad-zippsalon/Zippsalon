const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");

const {
  customerAvailabilityAliasQuerySchema,
  customerAvailabilityQuerySchema,
  nearbySalonQuerySchema,
  topRatedSalonQuerySchema,
} = require("../dist/validators/customer-discovery");
const { haversineDistanceKm, discoverNearbySalons } = require("../dist/modules/customer/customer-discovery.service");
const { findAvailablePublicStaff } = require("../dist/modules/direct-booking/public-booking-scheduling");
const { prisma } = require("../dist/infrastructure/database/prisma");

test("shared staff eligibility respects live status, attendance, and disabled slots", () => {
  const staff = {
    id: "staff-1",
    isActive: true,
    availabilityStatus: "ACTIVE",
    slotBlocks: [],
    attendance: [{ status: "PRESENT", checkOutTime: null }],
    staffProfile: {
      employmentStatus: "ACTIVE",
      serviceAssignments: [{ serviceId: "service-1" }],
      workingSchedule: {
        isActive: true,
        appointmentAvailability: true,
        workingDays: ["MONDAY"],
        weeklyOffDays: [],
        shiftStartTime: "09:00",
        shiftEndTime: "20:00",
        breakStartTime: null,
        breakEndTime: null,
        maximumDailyBookings: null,
      },
    },
  };
  const start = new Date("2026-12-07T04:00:00.000Z");
  const end = new Date("2026-12-07T04:30:00.000Z");
  const available = (candidate, bookings = []) => findAvailablePublicStaff(
    [candidate],
    ["service-1"],
    "MONDAY",
    start,
    end,
    bookings,
    "09:30",
    "10:00",
  );

  assert.equal(available(staff), staff);
  assert.equal(available({ ...staff, availabilityStatus: "INACTIVE" }), undefined);
  assert.equal(available({
    ...staff,
    availabilityStatus: "BUSY",
    availabilityStatusBeforeBusy: "INACTIVE",
  }), undefined);
  assert.equal(available({ ...staff, slotBlocks: [{ startTime: "09:15", endTime: "09:45" }] }), undefined);
  assert.equal(available({
    ...staff,
    attendance: [{ status: "PRESENT", checkOutTime: new Date("2026-12-07T03:00:00.000Z") }],
  }), undefined);
});

test("shared staff eligibility uses actual booking service duration for interval conflicts", () => {
  const staff = {
    id: "staff-2",
    isActive: true,
    availabilityStatus: "ACTIVE",
    attendance: [],
    slotBlocks: [],
    staffProfile: {
      employmentStatus: "ACTIVE",
      serviceAssignments: [{ serviceId: "service-1" }],
      workingSchedule: {
        isActive: true,
        appointmentAvailability: true,
        workingDays: ["MONDAY"],
        weeklyOffDays: [],
        shiftStartTime: "09:00",
        shiftEndTime: "20:00",
        breakStartTime: null,
        breakEndTime: null,
        maximumDailyBookings: null,
      },
    },
  };
  const bookings = [{
    staffId: "staff-2",
    status: "CONFIRMED",
    bookingDate: new Date("2026-12-07T03:30:00.000Z"),
    services: [{ quantity: 1, service: { baseDuration: 60 }, combo: null }],
  }];
  const check = (start, end, localStartTime, localEndTime) => findAvailablePublicStaff(
    [staff],
    ["service-1"],
    "MONDAY",
    new Date(start),
    new Date(end),
    bookings,
    localStartTime,
    localEndTime,
  );

  assert.equal(check("2026-12-07T04:00:00.000Z", "2026-12-07T04:30:00.000Z", "09:30", "10:00"), undefined);
  assert.equal(check("2026-12-07T04:30:00.000Z", "2026-12-07T05:00:00.000Z", "10:00", "10:30"), staff);
});

test("nearby salon queries use cursor pagination and reject invalid GPS values", () => {
  const query = nearbySalonQuerySchema.parse({ latitude: "28.6139", longitude: "77.2090" });
  assert.equal(query.latitude, 28.6139);
  assert.equal(query.radius, 5);
  assert.equal(query.limit, 20);
  assert.equal(Object.prototype.hasOwnProperty.call(query, "page"), false);
  assert.equal(nearbySalonQuerySchema.safeParse({
    latitude: 28.6139,
    longitude: 77.209,
    page: "2",
  }).success, false);
  assert.equal(nearbySalonQuerySchema.parse({
    latitude: 28.6139,
    longitude: 77.209,
    category: "Hair",
  }).category, "Hair");
  assert.equal(nearbySalonQuerySchema.safeParse({
    latitude: 28.6139,
    longitude: 77.209,
    categoryId: "not-a-uuid",
  }).success, false);
  assert.equal(nearbySalonQuerySchema.safeParse({ latitude: "-90.01", longitude: "0" }).success, false);
  assert.equal(nearbySalonQuerySchema.safeParse({ latitude: "0", longitude: "180.01" }).success, false);
  assert.equal(nearbySalonQuerySchema.safeParse({ latitude: "0", longitude: "0", cursor: "" }).success, false);
});

test("top-rated salon queries normalize empty search and validate coordinates and pagination", () => {
  assert.deepEqual(topRatedSalonQuerySchema.parse({ category: "Hair", page: "2", limit: "50" }), {
    page: 2,
    limit: 50,
    category: "Hair",
  });
  assert.equal(topRatedSalonQuerySchema.parse({ search: "" }).search, undefined);
  assert.equal(topRatedSalonQuerySchema.parse({ search: "   " }).search, undefined);
  assert.equal(topRatedSalonQuerySchema.parse({ search: "Delhi" }).search, "Delhi");
  assert.equal(topRatedSalonQuerySchema.safeParse({ search: "x".repeat(121) }).success, false);
  assert.deepEqual(topRatedSalonQuerySchema.parse({ latitude: "28.4595", longitude: "77.0266" }).latitude, 28.4595);
  assert.equal(topRatedSalonQuerySchema.parse({ latitude: "28.4595", longitude: "77.0266" }).longitude, 77.0266);
  for (const [latitude, longitude] of [[90.01, 0], [-90.01, 0], [0, 180.01], [0, -180.01]]) {
    assert.equal(topRatedSalonQuerySchema.safeParse({ latitude, longitude }).success, false);
  }
  assert.equal(topRatedSalonQuerySchema.safeParse({ page: 0 }).success, false);
  assert.equal(topRatedSalonQuerySchema.safeParse({ limit: 101 }).success, false);
});

test("customer availability schemas accept date aliases and require the salon on the compatibility route", () => {
  const salonId = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
  const serviceIds = "6ba7b811-9dad-11d1-80b4-00c04fd430c8,6ba7b812-9dad-11d1-80b4-00c04fd430c8";
  assert.equal(customerAvailabilityAliasQuerySchema.parse({
    salonId,
    serviceIds,
    appointmentDate: "2026-12-03",
  }).appointmentDate, "2026-12-03");
  assert.equal(customerAvailabilityQuerySchema.parse({
    serviceIds,
    date: "2026-12-03",
  }).date, "2026-12-03");
  assert.equal(customerAvailabilityAliasQuerySchema.safeParse({
    serviceIds,
    date: "2026-12-03",
  }).success, false);
  assert.equal(customerAvailabilityQuerySchema.safeParse({ serviceIds }).success, false);
});

test("Haversine distance returns the expected equatorial distance", () => {
  assert.ok(Math.abs(haversineDistanceKm(0, 0, 0, 1) - 111.195) < 0.01);
  assert.equal(haversineDistanceKm(28.6139, 77.209, 28.6139, 77.209), 0);
});

test("nearby salon cursors paginate across radius bands with consistent totals and no duplicates", async () => {
  const originalQueryRaw = prisma.$queryRaw;
  const queryRows = [
    [],
    [{
      location_id: "location-near",
      salon_id: "salon-near",
      branch_id: null,
      salon_name: "Near Salon",
      branch_name: null,
      address: "New Delhi",
      latitude: 28.62,
      longitude: 77.21,
      phone: null,
      logo: null,
      rating: 4.5,
      review_count: 2,
      popularity: 8,
      distance_m: 1200,
      is_open: true,
      total_current: 1,
      total_max: 4,
    }],
    [{
      location_id: "location-near-2",
      salon_id: "salon-near-2",
      branch_id: null,
      salon_name: "Near Salon 2",
      branch_name: null,
      address: "New Delhi",
      latitude: 28.63,
      longitude: 77.22,
      phone: null,
      logo: null,
      rating: 4.4,
      review_count: 1,
      popularity: 6,
      distance_m: 2500,
      is_open: true,
      total_current: 2,
      total_max: 4,
    }],
    [{ location_id: null, total_current: 2, total_max: 4 }],
    [{
      location_id: "location-far",
      salon_id: "salon-far",
      branch_id: null,
      salon_name: "Far Salon",
      branch_name: null,
      address: "New Delhi",
      latitude: 28.67,
      longitude: 77.21,
      phone: null,
      logo: null,
      rating: 4,
      review_count: 1,
      popularity: 3,
      distance_m: 7000,
      is_open: false,
      total_current: 3,
      total_max: 4,
    }],
    [{
      location_id: "location-far-2",
      salon_id: "salon-far-2",
      branch_id: null,
      salon_name: "Far Salon 2",
      branch_name: null,
      address: "New Delhi",
      latitude: 28.68,
      longitude: 77.21,
      phone: null,
      logo: null,
      rating: 3.9,
      review_count: 1,
      popularity: 2,
      distance_m: 9000,
      is_open: false,
      total_current: 4,
      total_max: 4,
    }],
  ];

  prisma.$queryRaw = async (rawQuery) => {
    if (rawQuery.sql.includes("AS vendor_id")) return [];
    assert.doesNotMatch(rawQuery.sql, /\bOFFSET\b/);
    assert.match(rawQuery.sql, /review\."reviewType" = 'SALON'/);
    assert.match(rawQuery.sql, /review\."status" IN \('APPROVED', 'PUBLISHED'\)/);
    assert.match(rawQuery.sql, /review\."visibility" = 'PUBLIC'/);
    return queryRows.shift();
  };
  try {
    const query = nearbySalonQuerySchema.parse({ latitude: 28.6139, longitude: 77.209, limit: 1 });
    const firstPage = await discoverNearbySalons(query);
    assert.deepEqual(firstPage.salons.map(({ salonId }) => salonId), ["salon-near"]);
    assert.equal(firstPage.total, 4);
    assert.equal(firstPage.hasMore, true);
    assert.ok(firstPage.nextCursor);

    const nextPage = await discoverNearbySalons({ ...query, cursor: firstPage.nextCursor });
    assert.deepEqual(nextPage.salons.map(({ salonId }) => salonId), ["salon-near-2"]);
    assert.equal(nextPage.searchRadius, 10);
    assert.equal(nextPage.total, 4);
    assert.equal(nextPage.hasMore, true);

    const thirdPage = await discoverNearbySalons({ ...query, cursor: nextPage.nextCursor });
    assert.deepEqual(thirdPage.salons.map(({ salonId }) => salonId), ["salon-far"]);
    assert.equal(thirdPage.searchRadius, 15);
    assert.equal(thirdPage.total, 4);
    assert.equal(thirdPage.hasMore, true);

    const fourthPage = await discoverNearbySalons({ ...query, cursor: thirdPage.nextCursor });
    assert.deepEqual(fourthPage.salons.map(({ salonId }) => salonId), ["salon-far-2"]);
    assert.equal(fourthPage.total, 4);
    assert.equal(fourthPage.hasMore, false);
    assert.equal(fourthPage.nextCursor, null);
    const allIds = [
      ...firstPage.salons,
      ...nextPage.salons,
      ...thirdPage.salons,
      ...fourthPage.salons,
    ].map(({ salonId }) => salonId);
    assert.deepEqual(allIds, ["salon-near", "salon-near-2", "salon-far", "salon-far-2"]);
    await assert.rejects(
      discoverNearbySalons({ ...query, cursor: "malformed-cursor" }),
      (error) => error.status === 400 && error.code === "INVALID_NEARBY_CURSOR",
    );
  } finally {
    prisma.$queryRaw = originalQueryRaw;
  }
});

test("nearby total reflects only the current radius when auto-expand is disabled", () => {
  const script = `
    const { prisma } = require("./dist/infrastructure/database/prisma");
    prisma.$queryRaw = async (query) => query.sql.includes("AS vendor_id") ? [] : [{
      location_id: "location-one",
      salon_id: "salon-one",
      branch_id: null,
      salon_name: "Salon",
      branch_name: null,
      address: null,
      latitude: 0,
      longitude: 0,
      phone: null,
      logo: null,
      rating: null,
      review_count: 0,
      popularity: 0,
      distance_m: 1000,
      is_open: false,
      total_current: 2,
      total_max: 4,
    }];
    const { nearbySalonQuerySchema } = require("./dist/validators/customer-discovery");
    const { discoverNearbySalons } = require("./dist/modules/customer/customer-discovery.service");
    discoverNearbySalons(nearbySalonQuerySchema.parse({ latitude: 0, longitude: 0, limit: 1 }))
      .then(({ total, hasMore, searchRadius }) => console.log(JSON.stringify({ total, hasMore, searchRadius })))
      .catch((error) => { console.error(error); process.exitCode = 1; })
      .finally(() => prisma.$disconnect());
  `;
  const output = execFileSync(process.execPath, ["-e", script], {
    cwd: process.cwd(),
    env: { ...process.env, CUSTOMER_NEARBY_AUTO_EXPAND: "false" },
    encoding: "utf8",
  }).trim().split(/\r?\n/).pop();
  assert.deepEqual(JSON.parse(output), { total: 2, hasMore: true, searchRadius: 5 });
});
