const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("../dist/infrastructure/database/prisma");
const { listTopRatedSalons, publishedReviewSummaries } = require("../dist/modules/customer/customer-top-rated.service");

test("top-rated salon results include only ranked active-paid-plan rows and complete pagination totals", async () => {
  const originalQueryRaw = prisma.$queryRaw;
  const originalSalonFindMany = prisma.salon.findMany;
  const firstId = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
  const secondId = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
  let rankingQuery;
  prisma.$queryRaw = async (query) => {
    if (query.sql.includes("COUNT(*)::integer AS total")) return [{ total: 25 }];
    rankingQuery = query.sql;
    return [
      { salon_id: firstId, rating: 4.9, review_count: 125, subscription_type: "Premium", latitude: 28.63, longitude: 77.21 },
      { salon_id: secondId, rating: 4.8, review_count: 90, subscription_type: "Gold", latitude: null, longitude: null },
    ];
  };
  prisma.salon.findMany = async () => [
    { id: firstId, name: "One", address: null, images: [], contacts: [] },
    { id: secondId, name: "Two", address: null, images: [], contacts: [] },
  ];
  try {
    const result = await listTopRatedSalons({ page: 2, limit: 2, latitude: 28.61, longitude: 77.2 });
    assert.deepEqual(result.salons.map(({ id }) => id), [firstId, secondId]);
    assert.equal(result.salons[0].reviewCount, 125);
    assert.equal(result.salons[0].subscriptionType, "Premium");
    assert.equal(typeof result.salons[0].distance, "number");
    assert.ok(result.salons[0].distance > 0 && result.salons[0].distance < 5);
    assert.equal(result.salons[1].distance, null);
    assert.deepEqual(result.pagination, {
      page: 2,
      limit: 2,
      total: 25,
      totalPages: 13,
      hasNextPage: true,
      hasPreviousPage: true,
    });
    assert.match(rankingQuery, /subscription\."status" = 'ACTIVE'/);
    assert.match(rankingQuery, /subscription\."amount" > 0/);
    assert.match(rankingQuery, /review\."reviewType" = 'SALON'/);
    assert.match(rankingQuery, /review\."status" IN \('APPROVED', 'PUBLISHED'\)/);
    assert.match(rankingQuery, /review\."visibility" = 'PUBLIC'/);
    assert.match(rankingQuery, /ORDER BY rating DESC, review_count DESC/);
  } finally {
    prisma.$queryRaw = originalQueryRaw;
    prisma.salon.findMany = originalSalonFindMany;
  }
});

test("top-rated salon search uses the joined address alias and parameterized name, city, and street filters", async () => {
  const originalQueryRaw = prisma.$queryRaw;
  const originalSalonFindMany = prisma.salon.findMany;
  const queries = [];
  prisma.$queryRaw = async (query) => {
    queries.push(query);
    return query.sql.includes("COUNT(*)::integer AS total") ? [{ total: 0 }] : [];
  };
  prisma.salon.findMany = async () => [];
  try {
    await listTopRatedSalons({ page: 1, limit: 10, search: "Delhi" });
    const rankingQuery = queries.find((query) => !query.sql.includes("COUNT(*)::integer AS total"));
    assert.match(rankingQuery.sql, /s\."name" ILIKE/);
    assert.match(rankingQuery.sql, /address\."city" ILIKE/);
    assert.match(rankingQuery.sql, /address\."line1" ILIKE/);
    assert.doesNotMatch(rankingQuery.sql, /(?:^|\s)a\."city"/);
    assert.ok(rankingQuery.values.includes("%Delhi%"));
    assert.match(rankingQuery.sql, /LEFT JOIN "Address" address ON address\."salonId" = s\."id"/);
  } finally {
    prisma.$queryRaw = originalQueryRaw;
    prisma.salon.findMany = originalSalonFindMany;
  }
});

test("home salon review summaries aggregate only published public salon reviews in one grouped query", async () => {
  const originalGroupBy = prisma.review.groupBy;
  let query;
  prisma.review.groupBy = async (input) => {
    query = input;
    return [{ salonId: "salon-id", _avg: { rating: 4.5 }, _count: { _all: 4 } }];
  };
  try {
    const summaries = await publishedReviewSummaries(["salon-id"]);
    assert.deepEqual(summaries.get("salon-id"), { rating: 4.5, reviewCount: 4 });
    assert.deepEqual(query.where, {
      salonId: { in: ["salon-id"] },
      reviewType: "SALON",
      status: { in: ["APPROVED", "PUBLISHED"] },
      visibility: "PUBLIC",
      rating: { gte: 1, lte: 5 },
    });
  } finally {
    prisma.review.groupBy = originalGroupBy;
  }
});
