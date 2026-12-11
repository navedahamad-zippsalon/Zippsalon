import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { resolveDashboardScope } from "../dashboard/dashboard.service";
import type { PartnerCustomersQuery } from "./partner-customers.validation";

type PartnerCustomerActor = { userId: string; roles: string[] };
type PartnerCustomerScope = { salonIds: string[]; branchId?: string };

type CustomerListRow = {
  customerId: string;
  name: string;
  phone: string | null;
  segment: "LOYAL" | "REPEAT" | "NEW";
  totalBookings: number;
  completedVisits: number;
  totalSpent: number;
  firstVisit: Date | null;
  lastVisit: Date | null;
};

type CustomerListResult = {
  totalClients: number;
  repeatRatePercent: number;
  newLast30Days: number;
  items: CustomerListRow[];
  total: number;
};

/**
 * Builds a PostgreSQL aggregate query so pagination and customer segments are
 * computed without loading bookings into the application process.
 */
export function buildPartnerCustomersQuery(
  query: PartnerCustomersQuery,
  scope: PartnerCustomerScope,
  now = new Date(),
): Prisma.Sql {
  const search = query.search?.trim();
  const newCustomerCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const searchFilter = search
    ? Prisma.sql`AND (
        POSITION(LOWER(${search}) IN LOWER(CONCAT_WS(' ', u."firstName", u."lastName"))) > 0
        OR (
          LENGTH(REGEXP_REPLACE(${search}, '[^0-9]', '', 'g')) > 0
          AND POSITION(
            REGEXP_REPLACE(${search}, '[^0-9]', '', 'g')
            IN REGEXP_REPLACE(COALESCE(u."phone", ''), '[^0-9]', '', 'g')
          ) > 0
        )
      )`
    : Prisma.empty;
  const branchFilter = scope.branchId
    ? Prisma.sql`AND b."branchId" = ${scope.branchId}`
    : Prisma.empty;
  const segmentFilter = query.segment === "repeat"
    ? Prisma.sql`AND c."completedVisits" >= 2`
    : query.segment === "new"
      ? Prisma.sql`AND c."firstVisit" >= ${newCustomerCutoff} AND c."firstVisit" <= ${now}`
      : Prisma.empty;
  const orderBy = query.segment === "top"
    ? Prisma.sql`c."totalSpend" DESC, c."completedVisits" DESC, c."lastVisit" DESC NULLS LAST, c.id ASC`
    : Prisma.sql`c."completedVisits" DESC, c."totalSpend" DESC, c."lastVisit" DESC NULLS LAST, c.id ASC`;
  const pageOrderBy = query.segment === "top"
    ? Prisma.sql`p."totalSpend" DESC, p."completedVisits" DESC, p."lastVisit" DESC NULLS LAST, p.id ASC`
    : Prisma.sql`p."completedVisits" DESC, p."totalSpend" DESC, p."lastVisit" DESC NULLS LAST, p.id ASC`;

  return Prisma.sql`
    WITH customer_metrics AS (
      SELECT
        b."customerId" AS id,
        COUNT(*)::int AS "totalBookings",
        COUNT(*) FILTER (WHERE b.status = 'DONE')::int AS "completedVisits",
        COALESCE(SUM(b."totalPaid") FILTER (WHERE b.status = 'DONE'), 0)::float8 AS "totalSpend",
        MIN(b."bookingDate") FILTER (WHERE b.status = 'DONE') AS "firstVisit",
        MAX(b."bookingDate") FILTER (WHERE b.status = 'DONE') AS "lastVisit"
      FROM "Booking" b
      WHERE b."salonId" IN (${Prisma.join(scope.salonIds)})
        ${branchFilter}
      GROUP BY b."customerId"
    ),
    customers AS (
      SELECT
        u.id,
        TRIM(CONCAT_WS(' ', NULLIF(u."firstName", ''), NULLIF(u."lastName", ''))) AS name,
        u.phone,
        c."totalBookings",
        c."completedVisits",
        c."totalSpend",
        c."firstVisit",
        c."lastVisit",
        CASE
          WHEN c."completedVisits" >= 6 THEN 'LOYAL'
          WHEN c."completedVisits" >= 2 THEN 'REPEAT'
          ELSE 'NEW'
        END AS segment
      FROM customer_metrics c
      JOIN "User" u ON u.id = c.id
      WHERE TRUE ${searchFilter}
    ),
    summary AS (
      SELECT
        COUNT(*)::int AS "totalClients",
        COALESCE(
          ROUND(
            100.0 * COUNT(*) FILTER (WHERE "completedVisits" >= 2) / NULLIF(COUNT(*), 0),
            2
          ),
          0
        )::float8 AS "repeatRatePercent",
        COUNT(*) FILTER (
          WHERE "firstVisit" >= ${newCustomerCutoff} AND "firstVisit" <= ${now}
        )::int AS "newLast30Days"
      FROM customers
    ),
    matched AS (
      SELECT * FROM customers c WHERE TRUE ${segmentFilter}
    ),
    page_rows AS (
      SELECT * FROM matched c
      ORDER BY ${orderBy}
      LIMIT ${query.limit}
      OFFSET ${(query.page - 1) * query.limit}
    )
    SELECT
      summary."totalClients",
      summary."repeatRatePercent",
      summary."newLast30Days",
      (SELECT COUNT(*)::int FROM matched) AS total,
      COALESCE(
        (
          SELECT JSONB_AGG(
            JSONB_BUILD_OBJECT(
              'customerId', p.id,
              'name', p.name,
              'phone', p.phone,
              'segment', p.segment,
              'totalBookings', p."totalBookings",
              'completedVisits', p."completedVisits",
              'totalSpent', p."totalSpend",
              'firstVisit', p."firstVisit",
              'lastVisit', p."lastVisit"
            ) ORDER BY ${pageOrderBy}
          )
          FROM page_rows p
        ),
        '[]'::jsonb
      ) AS items
    FROM summary`;
}

export const partnerCustomersService = {
  async list(query: PartnerCustomersQuery, actor: PartnerCustomerActor) {
    const scope = await resolveDashboardScope(query, actor);
    if (!scope.salonIds.length) {
      return {
        summary: { totalClients: 0, repeatRatePercent: 0, newLast30Days: 0 },
        data: [],
        meta: {
          page: query.page,
          limit: query.limit,
          total: 0,
          pages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      };
    }

    const [result] = await prisma.$queryRaw<CustomerListResult[]>(buildPartnerCustomersQuery(query, scope));
    const total = result?.total ?? 0;
    return {
      summary: {
        totalClients: result?.totalClients ?? 0,
        repeatRatePercent: Number(result?.repeatRatePercent ?? 0),
        newLast30Days: result?.newLast30Days ?? 0,
      },
      data: result?.items ?? [],
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        pages: total ? Math.ceil(total / query.limit) : 0,
        hasNextPage: query.page * query.limit < total,
        hasPreviousPage: query.page > 1 && total > 0,
      },
    };
  },
};
