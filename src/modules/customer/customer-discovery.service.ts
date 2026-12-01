import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { customerDiscoveryConfig } from "../../config/customer-discovery";
import type { NearbySalonQuery } from "../../validators/customer-discovery";
import { isBranchModuleEnabled } from "../salon/branch-access.service";
import { resolveServiceCategoryFilter } from "./customer-salon-category.service";

type DiscoveryCursor = {
  version: 1;
  fingerprint: string;
  radiusIndex: number;
  lowerRadiusKm: number;
  lastId: string;
  lastDistanceMeters: number;
  lastSortValue: number;
  returnedCount: number;
};

type CandidateRow = {
  location_id: string | null;
  salon_id: string | null;
  branch_id: string | null;
  salon_name: string | null;
  branch_name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  logo: string | null;
  rating: number | null;
  review_count: number | bigint | null;
  popularity: number | bigint | null;
  distance_m: number | null;
  is_open: boolean | null;
  total_current: number | bigint;
  total_max: number | bigint;
};

const radiusSteps = customerDiscoveryConfig.radiusStepsKm;
const maxRadiusIndex = radiusSteps.length - 1;
const fail = (status: number, code: string, message: string): never => {
  throw { status, code, message };
};

export const haversineDistanceKm = (latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number) => {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(latitudeB - latitudeA);
  const longitudeDelta = radians(longitudeB - longitudeA);
  const value = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, value)));
};

const initialRadiusIndex = (requestedRadius: number) => {
  const index = radiusSteps.findIndex((step) => step >= requestedRadius);
  return index < 0 ? maxRadiusIndex : index;
};

const requestFingerprint = (query: NearbySalonQuery, startIndex: number) => crypto
  .createHash("sha256")
  .update(JSON.stringify({
    latitude: query.latitude,
    longitude: query.longitude,
    startIndex,
    search: query.search?.toLocaleLowerCase() ?? null,
    city: query.city?.toLocaleLowerCase() ?? null,
    categoryId: query.categoryId ?? null,
    category: query.category?.toLocaleLowerCase() ?? null,
    serviceIds: [...query.serviceIds].sort(),
    minRating: query.minRating ?? null,
    isOpen: query.isOpen ?? null,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
  }))
  .digest("hex");

const encodeCursor = (cursor: DiscoveryCursor) => Buffer.from(JSON.stringify(cursor)).toString("base64url");

const decodeCursor = (token: string, fingerprint: string): DiscoveryCursor => {
  try {
    const cursor = JSON.parse(Buffer.from(token, "base64url").toString("utf8")) as DiscoveryCursor;
    if (cursor.version !== 1
      || cursor.fingerprint !== fingerprint
      || !Number.isInteger(cursor.radiusIndex)
      || cursor.radiusIndex < 0
      || cursor.radiusIndex > maxRadiusIndex
      || !Number.isFinite(cursor.lowerRadiusKm)
      || (cursor.lowerRadiusKm !== 0 && cursor.lowerRadiusKm !== radiusSteps[cursor.radiusIndex - 1])
      || typeof cursor.lastId !== "string"
      || !Number.isFinite(cursor.lastDistanceMeters)
      || !Number.isFinite(cursor.lastSortValue)
      || !Number.isInteger(cursor.returnedCount)
      || cursor.returnedCount < 0) {
      fail(400, "INVALID_NEARBY_CURSOR", "The nearby salon cursor is invalid or does not match these filters.");
    }
    return cursor;
  } catch (error) {
    if ((error as { status?: number }).status === 400) throw error;
    return fail(400, "INVALID_NEARBY_CURSOR", "The nearby salon cursor is invalid.");
  }
};

const longitudeDeltaForRadius = (latitude: number, radiusKm: number) => {
  const latitudeDelta = radiusKm / 111.32;
  if (latitude + latitudeDelta >= 90 || latitude - latitudeDelta <= -90) return 180;
  return Math.min(180, radiusKm / (111.32 * Math.max(Math.cos(latitude * Math.PI / 180), 0.01)));
};

const longitudeBounds = (longitude: number, delta: number) => {
  if (delta >= 180) return Prisma.sql`TRUE`;
  const minimum = longitude - delta;
  const maximum = longitude + delta;
  if (minimum < -180) return Prisma.sql`(a."longitude" >= ${minimum + 360} OR a."longitude" <= ${maximum})`;
  if (maximum > 180) return Prisma.sql`(a."longitude" >= ${minimum} OR a."longitude" <= ${maximum - 360})`;
  return Prisma.sql`a."longitude" BETWEEN ${minimum} AND ${maximum}`;
};

const subscriptionEligibility = Prisma.sql`
  EXISTS (
    SELECT 1
    FROM "Subscription" subscription
    JOIN "SubscriptionPlan" subscription_plan ON subscription_plan."id" = subscription."planId"
    WHERE subscription."vendorId" = COALESCE(parent."ownerId", s."ownerId")
      AND subscription_plan."isActive" = TRUE
      AND subscription."status" IN ('ACTIVE', 'TRIALING', 'PAST_DUE')
      AND subscription."startsAt" <= CURRENT_TIMESTAMP
      AND (subscription."expiresAt" IS NULL OR subscription."expiresAt" > CURRENT_TIMESTAMP)
  )
`;

async function nearbyVendorIds(latitude: number, longitude: number) {
  const maximumRadiusKm = customerDiscoveryConfig.maximumRadiusKm;
  const latitudeDelta = maximumRadiusKm / 111.32;
  const longitudeDelta = longitudeDeltaForRadius(latitude, maximumRadiusKm);
  const latitudeMinimum = Math.max(-90, latitude - latitudeDelta);
  const latitudeMaximum = Math.min(90, latitude + latitudeDelta);
  const rows = await prisma.$queryRaw<Array<{ vendor_id: string }>>(Prisma.sql`
    SELECT DISTINCT COALESCE(parent."ownerId", s."ownerId") AS vendor_id
    FROM "Salon" s
    LEFT JOIN "Salon" parent ON parent."id" = s."parentId"
    JOIN "Address" a ON a."salonId" = s."id"
    JOIN "User" owner ON owner."id" = COALESCE(parent."ownerId", s."ownerId")
    WHERE s."isActive" = TRUE
      AND (s."parentId" IS NULL OR parent."isActive" = TRUE)
      AND owner."isActive" = TRUE
      AND a."latitude" BETWEEN ${latitudeMinimum} AND ${latitudeMaximum}
      AND a."longitude" BETWEEN -180 AND 180
      AND ${longitudeBounds(longitude, longitudeDelta)}
      AND ${subscriptionEligibility}
  `);
  const vendorIds = [...new Set(rows.map(({ vendor_id }) => vendor_id))];
  const branchAccess = await Promise.all(vendorIds.map(async (vendorId) => ({
    vendorId,
    enabled: await isBranchModuleEnabled(vendorId),
  })));
  return branchAccess.filter(({ enabled }) => enabled).map(({ vendorId }) => vendorId);
}

function keysetCondition(query: NearbySalonQuery, cursor?: DiscoveryCursor) {
  if (!cursor) return Prisma.empty;
  const comparison = query.sortOrder === "asc" ? Prisma.sql`>` : Prisma.sql`<`;
  if (query.sortBy === "distance") {
    return Prisma.sql`AND (
      distance_m ${comparison} ${cursor.lastSortValue}
      OR (distance_m = ${cursor.lastSortValue} AND location_id > ${cursor.lastId})
    )`;
  }
  const sortColumn = query.sortBy === "rating" ? Prisma.sql`COALESCE(rating, 0)` : Prisma.sql`popularity`;
  return Prisma.sql`AND (
    ${sortColumn} ${comparison} ${cursor.lastSortValue}
    OR (${sortColumn} = ${cursor.lastSortValue} AND distance_m > ${cursor.lastDistanceMeters})
    OR (${sortColumn} = ${cursor.lastSortValue} AND distance_m = ${cursor.lastDistanceMeters} AND location_id > ${cursor.lastId})
  )`;
}

function orderBy(query: NearbySalonQuery) {
  if (query.sortBy === "distance") {
    return query.sortOrder === "asc"
      ? Prisma.sql`distance_m ASC, location_id ASC`
      : Prisma.sql`distance_m DESC, location_id ASC`;
  }
  if (query.sortBy === "rating") {
    return query.sortOrder === "asc"
      ? Prisma.sql`COALESCE(rating, 0) ASC, distance_m ASC, location_id ASC`
      : Prisma.sql`COALESCE(rating, 0) DESC, distance_m ASC, location_id ASC`;
  }
  return query.sortOrder === "asc"
    ? Prisma.sql`popularity ASC, distance_m ASC, location_id ASC`
    : Prisma.sql`popularity DESC, distance_m ASC, location_id ASC`;
}

async function queryRadiusBand(
  query: NearbySalonQuery,
  lowerRadiusKm: number,
  upperRadiusKm: number,
  enabledVendorIds: string[],
  limit: number,
  cursor?: DiscoveryCursor,
  offset = 0,
  categoryId?: string,
) {
  const maxRadiusMeters = customerDiscoveryConfig.maximumRadiusKm * 1000;
  const upperRadiusMeters = upperRadiusKm * 1000;
  const lowerRadiusMeters = lowerRadiusKm * 1000;
  const lowerRadiusFilter = lowerRadiusMeters === 0
    ? Prisma.sql`distance_m >= ${lowerRadiusMeters}`
    : Prisma.sql`distance_m > ${lowerRadiusMeters}`;
  const latitudeDelta = customerDiscoveryConfig.maximumRadiusKm / 111.32;
  const longitudeDelta = longitudeDeltaForRadius(query.latitude, customerDiscoveryConfig.maximumRadiusKm);
  const latitudeMinimum = Math.max(-90, query.latitude - latitudeDelta);
  const latitudeMaximum = Math.min(90, query.latitude + latitudeDelta);
  const vendorFilter = enabledVendorIds.length
    ? Prisma.sql`(s."parentId" IS NULL OR COALESCE(parent."ownerId", s."ownerId") IN (${Prisma.join(enabledVendorIds)}))`
    : Prisma.sql`s."parentId" IS NULL`;
  const searchFilter = query.search
    ? Prisma.sql`AND (s."name" ILIKE ${`%${query.search}%`} OR COALESCE(parent."name", s."name") ILIKE ${`%${query.search}%`} OR a."city" ILIKE ${`%${query.search}%`} OR a."line1" ILIKE ${`%${query.search}%`})`
    : Prisma.empty;
  const cityFilter = query.city
    ? Prisma.sql`AND a."city" ILIKE ${query.city}`
    : Prisma.empty;
  const serviceFilter = query.serviceIds.length
    ? Prisma.sql`AND (
        SELECT COUNT(DISTINCT candidate_service."id")
        FROM "Service" candidate_service
        WHERE candidate_service."id" IN (${Prisma.join(query.serviceIds)})
          AND candidate_service."isActive" = TRUE
          AND (
            candidate_service."salonId" = s."id"
            OR candidate_service."salonId" = COALESCE(s."parentId", s."id")
            OR (
              s."parentId" IS NULL
              AND candidate_service."salonId" IN (
                SELECT child."id" FROM "Salon" child WHERE child."parentId" = s."id" AND child."isActive" = TRUE
              )
            )
          )
      ) = ${query.serviceIds.length}`
    : Prisma.empty;
  const categoryFilter = categoryId
    ? Prisma.sql`AND EXISTS (
        SELECT 1
        FROM "Service" category_service
        WHERE category_service."isActive" = TRUE
          AND category_service."categoryId" = ${categoryId}
          AND category_service."salonId" IN (s."id", COALESCE(s."parentId", s."id"))
      )`
    : Prisma.empty;
  const ratingFilter = query.minRating === undefined
    ? Prisma.empty
    : Prisma.sql`AND COALESCE(rating, 0) >= ${query.minRating}`;
  const openFilter = query.isOpen === undefined
    ? Prisma.empty
    : Prisma.sql`AND is_open = ${query.isOpen}`;
  const cursorFilter = cursor ? keysetCondition(query, cursor) : Prisma.empty;
  const pageOffset = cursor ? 0 : offset;
  const longitudeFilter = longitudeBounds(query.longitude, longitudeDelta);
  const localDay = Prisma.sql`lower(to_char(timezone(${customerDiscoveryConfig.timeZone}, CURRENT_TIMESTAMP), 'FMDay'))`;
  const previousLocalDay = Prisma.sql`lower(to_char(timezone(${customerDiscoveryConfig.timeZone}, CURRENT_TIMESTAMP) - INTERVAL '1 day', 'FMDay'))`;
  const localSchedule = Prisma.sql`(s."timings" -> ${localDay})`;
  const previousLocalSchedule = Prisma.sql`(s."timings" -> ${previousLocalDay})`;
  const openTime = Prisma.sql`(${localSchedule} ->> 'open')`;
  const closeTime = Prisma.sql`(${localSchedule} ->> 'close')`;
  const previousOpenTime = Prisma.sql`(${previousLocalSchedule} ->> 'open')`;
  const previousCloseTime = Prisma.sql`(${previousLocalSchedule} ->> 'close')`;
  const localTime = Prisma.sql`timezone(${customerDiscoveryConfig.timeZone}, CURRENT_TIMESTAMP)::time`;
  const distanceMeters = Prisma.sql`(
    2 * 6371000 * asin(sqrt(LEAST(1.0,
      power(sin(radians(a."latitude" - ${query.latitude}) / 2), 2)
      + cos(radians(${query.latitude})) * cos(radians(a."latitude"))
      * power(sin(radians(a."longitude" - ${query.longitude}) / 2), 2)
    )))
  )`;

  return prisma.$queryRaw<CandidateRow[]>(Prisma.sql`
    WITH raw_candidates AS MATERIALIZED (
      SELECT
        s."id" AS location_id,
        COALESCE(s."parentId", s."id") AS salon_id,
        CASE WHEN s."parentId" IS NULL THEN NULL ELSE s."id" END AS branch_id,
        COALESCE(parent."name", s."name") AS salon_name,
        CASE WHEN s."parentId" IS NULL THEN NULL ELSE s."name" END AS branch_name,
        concat_ws(', ', a."line1", a."line2", a."city", a."state") AS address,
        a."latitude" AS latitude,
        a."longitude" AS longitude,
        COALESCE(
          (SELECT concat(contact."countryCode", contact."phone")
           FROM "SalonContact" contact
           WHERE contact."salonId" = s."id"
           ORDER BY contact."isPrimary" DESC, contact."id" ASC
           LIMIT 1),
          (SELECT concat(contact."countryCode", contact."phone")
           FROM "SalonContact" contact
           WHERE contact."salonId" = COALESCE(s."parentId", s."id")
           ORDER BY contact."isPrimary" DESC, contact."id" ASC
           LIMIT 1)
        ) AS phone,
        COALESCE(
          (SELECT image."url" FROM "SalonImage" image WHERE image."salonId" = s."id" ORDER BY image."id" ASC LIMIT 1),
          (SELECT image."url" FROM "SalonImage" image WHERE image."salonId" = COALESCE(s."parentId", s."id") ORDER BY image."id" ASC LIMIT 1)
        ) AS logo,
        review_summary.rating AS rating,
        review_summary.review_count AS review_count,
        popularity_summary.popularity AS popularity,
        ${distanceMeters} AS distance_m,
        CASE
          WHEN lower(${localSchedule} ->> 'isOpen') = 'true'
            AND ${openTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            AND ${closeTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          THEN CASE
            WHEN ${openTime}::time <= ${closeTime}::time
              THEN ${localTime} >= ${openTime}::time AND ${localTime} < ${closeTime}::time
            ELSE ${localTime} >= ${openTime}::time OR ${localTime} < ${closeTime}::time
          END
          WHEN lower(${previousLocalSchedule} ->> 'isOpen') = 'true'
            AND ${previousOpenTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            AND ${previousCloseTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            AND ${previousOpenTime}::time > ${previousCloseTime}::time
            AND ${localTime} < ${previousCloseTime}::time
          THEN TRUE
          ELSE FALSE
        END AS is_open
      FROM "Salon" s
      LEFT JOIN "Salon" parent ON parent."id" = s."parentId"
      JOIN "Address" a ON a."salonId" = s."id"
      JOIN "User" owner ON owner."id" = COALESCE(parent."ownerId", s."ownerId")
      LEFT JOIN LATERAL (
        SELECT AVG(review."rating")::double precision AS rating, COUNT(*)::integer AS review_count
        FROM "Review" review
        WHERE review."status" = 'PUBLISHED'
          AND review."rating" BETWEEN 1 AND 5
          AND review."salonId" = COALESCE(s."parentId", s."id")
          AND (s."parentId" IS NULL OR review."branchId" = s."id" OR review."branchId" IS NULL)
      ) review_summary ON TRUE
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::integer AS popularity
        FROM "Booking" booking
        WHERE booking."salonId" = COALESCE(s."parentId", s."id")
          AND (s."parentId" IS NULL OR booking."branchId" = s."id")
          AND booking."status" NOT IN ('CANCELLED', 'NO_SHOW')
          AND booking."bookingDate" >= CURRENT_TIMESTAMP - INTERVAL '90 days'
            AND booking."bookingDate" <= CURRENT_TIMESTAMP
      ) popularity_summary ON TRUE
      WHERE s."isActive" = TRUE
        AND (s."parentId" IS NULL OR parent."isActive" = TRUE)
        AND owner."isActive" = TRUE
        AND ${subscriptionEligibility}
        AND ${vendorFilter}
        AND a."latitude" IS NOT NULL AND a."longitude" IS NOT NULL
        AND a."latitude" BETWEEN -90 AND 90
        AND a."longitude" BETWEEN -180 AND 180
        AND a."latitude" BETWEEN ${latitudeMinimum} AND ${latitudeMaximum}
        AND ${longitudeFilter}
        ${cityFilter}
        ${searchFilter}
        ${serviceFilter}
        ${categoryFilter}
    ),
    eligible AS MATERIALIZED (
      SELECT * FROM raw_candidates
      WHERE distance_m <= ${maxRadiusMeters}
        ${ratingFilter}
        ${openFilter}
    ),
    stats AS (
      SELECT
        COUNT(*) FILTER (WHERE distance_m <= ${upperRadiusMeters})::integer AS total_current,
        COUNT(*)::integer AS total_max
      FROM eligible
    ),
    page AS (
      SELECT * FROM eligible
      WHERE ${lowerRadiusFilter}
        AND distance_m <= ${upperRadiusMeters}
        ${cursorFilter}
      ORDER BY ${orderBy(query)}
      LIMIT ${limit + 1}
      OFFSET ${pageOffset}
    )
    SELECT page.*, stats.total_current, stats.total_max
    FROM stats
    LEFT JOIN page ON TRUE
    ORDER BY ${orderBy(query)}
  `);
}

export async function discoverNearbySalons(query: NearbySalonQuery) {
  const categoryId = await resolveServiceCategoryFilter(query.categoryId, query.category);
  const startIndex = initialRadiusIndex(query.radius);
  const fingerprint = requestFingerprint(query, startIndex);
  const cursor = query.cursor ? decodeCursor(query.cursor, fingerprint) : undefined;
  const enabledVendorIds = await nearbyVendorIds(query.latitude, query.longitude);
  let radiusIndex = cursor?.radiusIndex ?? startIndex;
  let lowerRadiusKm = cursor?.lowerRadiusKm ?? 0;
  let currentCursor = cursor;
  let offset = cursor ? 0 : (query.page - 1) * query.limit;
  let queryRows: CandidateRow[] = [];
  let resultRows: CandidateRow[] = [];

  while (true) {
    queryRows = await queryRadiusBand(
      query,
      lowerRadiusKm,
      radiusSteps[radiusIndex],
      enabledVendorIds,
      query.limit,
      currentCursor,
      offset,
      categoryId,
    );
    resultRows = queryRows.filter((row) => row.location_id !== null);
    if (resultRows.length
      || radiusIndex === maxRadiusIndex
      || (query.page > 1 && !cursor)) break;
    if (!customerDiscoveryConfig.autoExpand) break;
    radiusIndex += 1;
    lowerRadiusKm = radiusSteps[radiusIndex - 1];
    currentCursor = undefined;
    offset = 0;
  }

  const stats = queryRows[0];
  const pageRows = resultRows.slice(0, query.limit);
  const totalCurrent = Number(stats?.total_current ?? 0);
  const totalMax = Number(stats?.total_max ?? totalCurrent);
  const returnedCount = (cursor?.returnedCount ?? offset) + pageRows.length;
  const hasMore = returnedCount < (customerDiscoveryConfig.autoExpand ? totalMax : totalCurrent);
  const last = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && last
    ? encodeCursor({
      version: 1,
      fingerprint,
      radiusIndex,
      lowerRadiusKm,
      lastId: last.location_id!,
      lastDistanceMeters: Number(last.distance_m),
      lastSortValue: query.sortBy === "distance"
        ? Number(last.distance_m)
        : query.sortBy === "rating"
          ? Number(last.rating ?? 0)
          : Number(last.popularity ?? 0),
      returnedCount,
    })
    : null;

  return {
    customerLocation: { latitude: query.latitude, longitude: query.longitude },
    searchRadius: radiusSteps[radiusIndex],
    nextRadius: hasMore && radiusIndex < maxRadiusIndex ? radiusSteps[radiusIndex + 1] : null,
    hasMore,
    total: totalCurrent,
    nextCursor,
    salons: pageRows.map((row) => {
      const distanceKm = Math.round(haversineDistanceKm(
        query.latitude,
        query.longitude,
        Number(row.latitude),
        Number(row.longitude),
      ) * 100) / 100;
      return {
        salonId: row.salon_id,
        branchId: row.branch_id,
        salonName: row.salon_name,
        branchName: row.branch_name,
        address: row.address,
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
        phone: row.phone,
        distanceKm,
        distanceText: `${distanceKm.toFixed(1)} km away`,
        coverImage: row.logo,
        logo: row.logo,
        rating: row.rating === null ? null : Number(row.rating),
        reviewCount: Number(row.review_count ?? 0),
        isOpen: Boolean(row.is_open),
        popularity: Number(row.popularity ?? 0),
      };
    }),
  };
}
