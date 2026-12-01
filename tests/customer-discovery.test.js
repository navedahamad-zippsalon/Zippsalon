const test = require("node:test");
const assert = require("node:assert/strict");

const { nearbySalonQuerySchema, topRatedSalonQuerySchema } = require("../dist/validators/customer-discovery");
const { haversineDistanceKm, discoverNearbySalons } = require("../dist/modules/customer/customer-discovery.service");
const { prisma } = require("../dist/infrastructure/database/prisma");

test("nearby salon queries coerce coordinates and reject invalid GPS values", () => {
  const query = nearbySalonQuerySchema.parse({ latitude: "28.6139", longitude: "77.2090" });
  assert.equal(query.latitude, 28.6139);
  assert.equal(query.radius, 5);
  assert.equal(query.limit, 20);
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
});

test("top-rated salon queries validate pagination and optional search/category filters", () => {
  assert.deepEqual(topRatedSalonQuerySchema.parse({ category: "Hair", page: "2", limit: "50" }), {
    page: 2,
    limit: 50,
    category: "Hair",
  });
  assert.equal(topRatedSalonQuerySchema.safeParse({ page: 0 }).success, false);
  assert.equal(topRatedSalonQuerySchema.safeParse({ limit: 101 }).success, false);
});

test("Haversine distance returns the expected equatorial distance", () => {
  assert.ok(Math.abs(haversineDistanceKm(0, 0, 0, 1) - 111.195) < 0.01);
  assert.equal(haversineDistanceKm(28.6139, 77.209, 28.6139, 77.209), 0);
});

test("nearby salon cursors continue into the next radius band without repeating results", async () => {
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
      total_max: 2,
    }],
    [],
    [{ location_id: null, total_current: 1, total_max: 2 }],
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
      total_current: 2,
      total_max: 2,
    }],
  ];

  prisma.$queryRaw = async () => queryRows.shift();
  try {
    const query = nearbySalonQuerySchema.parse({ latitude: 28.6139, longitude: 77.209, limit: 1 });
    const firstPage = await discoverNearbySalons(query);
    assert.deepEqual(firstPage.salons.map(({ salonId }) => salonId), ["salon-near"]);
    assert.equal(firstPage.hasMore, true);
    assert.ok(firstPage.nextCursor);

    const nextPage = await discoverNearbySalons({ ...query, cursor: firstPage.nextCursor });
    assert.deepEqual(nextPage.salons.map(({ salonId }) => salonId), ["salon-far"]);
    assert.equal(nextPage.searchRadius, 10);
    assert.equal(nextPage.hasMore, false);
  } finally {
    prisma.$queryRaw = originalQueryRaw;
  }
});
