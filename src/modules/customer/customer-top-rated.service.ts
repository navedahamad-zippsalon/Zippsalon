import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { haversineDistanceKm } from "./customer-discovery.service";
import { resolveServiceCategoryFilter } from "./customer-salon-category.service";

type TopRatedQuery = {
  page: number;
  limit: number;
  search?: string;
  categoryId?: string;
  category?: string;
  latitude?: number;
  longitude?: number;
  includePagination?: boolean;
};

type RankedSalonRow = {
  salon_id: string | null;
  rating: number | null;
  review_count: number | bigint | null;
  subscription_type: string | null;
  latitude: number | null;
  longitude: number | null;
};

const topRatedSalonsSql = (search: string | undefined, categoryId: string | undefined) => {
  const searchFilter = search
    ? Prisma.sql`AND (
        s."name" ILIKE ${`%${search}%`}
        OR address."city" ILIKE ${`%${search}%`}
        OR address."line1" ILIKE ${`%${search}%`}
      )`
    : Prisma.empty;
  const categoryFilter = categoryId
    ? Prisma.sql`AND EXISTS (
        SELECT 1
        FROM "Service" service
        WHERE service."salonId" = s."id"
          AND service."isActive" = TRUE
          AND service."categoryId" = ${categoryId}
        UNION ALL
        SELECT 1
        FROM "Service" branch_service
        JOIN "Salon" branch ON branch."id" = branch_service."salonId"
        WHERE branch."parentId" = s."id"
          AND branch."isActive" = TRUE
          AND branch_service."isActive" = TRUE
          AND branch_service."categoryId" = ${categoryId}
      )`
    : Prisma.empty;
  return Prisma.sql`
    WITH review_summary AS MATERIALIZED (
      SELECT review."salonId", AVG(review."rating")::double precision AS rating, COUNT(*)::integer AS review_count
      FROM "Review" review
      WHERE review."reviewType" = 'SALON'
        AND review."status" IN ('APPROVED', 'PUBLISHED')
        AND review."visibility" = 'PUBLIC'
        AND review."rating" BETWEEN 1 AND 5
      GROUP BY review."salonId"
    ),
    eligible AS MATERIALIZED (
      SELECT
        s."id" AS salon_id,
        review_summary.rating,
        review_summary.review_count,
        paid_plan.plan_name AS subscription_type,
        address."latitude" AS latitude,
        address."longitude" AS longitude
      FROM "Salon" s
      JOIN "User" owner ON owner."id" = s."ownerId"
      JOIN LATERAL (
        SELECT plan."name" AS plan_name
        FROM "Subscription" subscription
        JOIN "SubscriptionPlan" plan ON plan."id" = subscription."planId"
        WHERE subscription."vendorId" = s."ownerId"
          AND subscription."status" = 'ACTIVE'
          AND subscription."startsAt" <= CURRENT_TIMESTAMP
          AND (subscription."expiresAt" IS NULL OR subscription."expiresAt" > CURRENT_TIMESTAMP)
          AND subscription."cancelledAt" IS NULL
          AND subscription."amount" > 0
          AND (plan."monthlyPrice" > 0 OR plan."annualPrice" > 0)
          AND plan."isActive" = TRUE
        ORDER BY subscription."startsAt" DESC, subscription."createdAt" DESC
        LIMIT 1
      ) paid_plan ON TRUE
      JOIN review_summary ON review_summary."salonId" = s."id" AND review_summary.review_count > 0
      LEFT JOIN "Address" address ON address."salonId" = s."id"
      WHERE s."isActive" = TRUE
        AND s."parentId" IS NULL
        AND owner."isActive" = TRUE
        ${searchFilter}
        ${categoryFilter}
    )
  `;
};

export async function listTopRatedSalons(query: TopRatedQuery) {
  const categoryId = await resolveServiceCategoryFilter(query.categoryId, query.category);
  const cte = topRatedSalonsSql(query.search, categoryId);
  const skip = (query.page - 1) * query.limit;
  const [totalRows, rows] = await Promise.all([
    query.includePagination === false
      ? Promise.resolve([{ total: 0 }])
      : prisma.$queryRaw<Array<{ total: number | bigint }>>(Prisma.sql`
        ${cte}
        SELECT COUNT(*)::integer AS total FROM eligible
      `),
    prisma.$queryRaw<RankedSalonRow[]>(Prisma.sql`
      ${cte}
      SELECT salon_id, rating, review_count, subscription_type, latitude, longitude
      FROM eligible
      ORDER BY rating DESC, review_count DESC, salon_id ASC
      LIMIT ${query.limit} OFFSET ${skip}
    `),
  ]);
  const total = Number(totalRows[0]?.total ?? 0);
  const pageRows = rows.filter((row): row is RankedSalonRow & { salon_id: string } => Boolean(row.salon_id));
  const salons = pageRows.length
    ? await prisma.salon.findMany({
      where: { id: { in: pageRows.map(({ salon_id }) => salon_id) } },
      select: {
        id: true,
        name: true,
        description: true,
        ownerId: true,
        parentId: true,
        timings: true,
        isActive: true,
        address: true,
        images: true,
        contacts: true,
      },
    })
    : [];
  const salonById = new Map(salons.map((salon) => [salon.id, salon]));
  const results = pageRows.flatMap((row) => {
    const salon = salonById.get(row.salon_id);
    if (!salon) return [];
    const hasLocation = query.latitude !== undefined && query.longitude !== undefined
      && row.latitude !== null && row.longitude !== null;
    const distance = hasLocation
      ? Math.round(haversineDistanceKm(query.latitude!, query.longitude!, row.latitude!, row.longitude!) * 100) / 100
      : null;
    return [{
      ...salon,
      rating: Number(row.rating),
      reviewCount: Number(row.review_count ?? 0),
      subscriptionType: row.subscription_type,
      distance,
    }];
  });
  return {
    salons: results,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
      hasNextPage: query.page * query.limit < total,
      hasPreviousPage: query.page > 1 && total > 0,
    },
  };
}

export async function publishedReviewSummaries(salonIds: string[]) {
  if (!salonIds.length) return new Map<string, { rating: number | null; reviewCount: number }>();
  const rows = await prisma.review.groupBy({
    by: ["salonId"],
    where: {
      salonId: { in: salonIds },
      reviewType: "SALON",
      status: { in: ["APPROVED", "PUBLISHED"] },
      visibility: "PUBLIC",
      rating: { gte: 1, lte: 5 },
    },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.salonId, {
    rating: row._avg.rating,
    reviewCount: row._count._all,
  }]));
}
