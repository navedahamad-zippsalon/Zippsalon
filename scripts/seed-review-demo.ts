import "dotenv/config";
import { Prisma, PrismaClient } from "@prisma/client";

const DEMO_BOOKING_PREFIX = "demo:zippsalon:v1:booking:";
const DEMO_REVIEW_PREFIX = "[DEMO REVIEW]";
const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const prisma = new PrismaClient();

function assertSafeDatabaseTarget() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Review demo seed refuses to run in production.");
  }
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) throw new Error("DATABASE_URL is required.");
  const databaseUrl = new URL(rawUrl);
  const databaseName = databaseUrl.pathname.replace(/^\/+/, "").split("?")[0];
  if (!localHosts.has(databaseUrl.hostname) || databaseName !== "zippsalon") {
    throw new Error("Review demo seed is restricted to the local zippsalon database.");
  }
}

async function main() {
  assertSafeDatabaseTarget();
  const bookings = await prisma.booking.findMany({
    where: {
      notes: { startsWith: DEMO_BOOKING_PREFIX },
      status: "DONE",
    },
    select: {
      id: true,
      customerId: true,
      salonId: true,
      branchId: true,
      staffId: true,
      services: {
        select: {
          id: true,
          staffId: true,
          service: { select: { id: true, name: true } },
          combo: { select: { items: { select: { service: { select: { id: true, name: true } } } } } },
        },
      },
    },
  });

  const inserts: Prisma.ReviewCreateManyInput[] = [];
  let existing = 0;
  for (const booking of bookings) {
    const salonReview = await prisma.review.findFirst({
      where: { bookingId: booking.id, customerId: booking.customerId, reviewType: "SALON" },
      select: { id: true },
    });
    if (salonReview) {
      existing += 1;
    } else {
      inserts.push({
        customerId: booking.customerId,
        bookingId: booking.id,
        salonId: booking.salonId,
        branchId: booking.branchId,
        staffId: booking.staffId,
        reviewType: "SALON",
        rating: 4 + (inserts.length % 2),
        comment: `${DEMO_REVIEW_PREFIX} Friendly staff and a welcoming salon experience.`,
        status: "PUBLISHED",
        visibility: "PUBLIC",
      });
    }

    for (const bookingService of booking.services) {
      const services = bookingService.service
        ? [bookingService.service]
        : (bookingService.combo?.items ?? []).map(({ service }) => service);
      for (const service of services) {
        const serviceReview = await prisma.review.findFirst({
          where: {
            bookingId: booking.id,
            customerId: booking.customerId,
            reviewType: "SERVICE",
            serviceId: service.id,
          },
          select: { id: true },
        });
        if (serviceReview) {
          existing += 1;
          continue;
        }
        inserts.push({
          customerId: booking.customerId,
          bookingId: booking.id,
          bookingServiceId: bookingService.id,
          salonId: booking.salonId,
          branchId: booking.branchId,
          staffId: bookingService.staffId ?? booking.staffId,
          serviceId: service.id,
          reviewType: "SERVICE",
          rating: 4 + (inserts.length % 2),
          comment: `${DEMO_REVIEW_PREFIX} ${service.name} was professional and worth recommending.`,
          status: "PUBLISHED",
          visibility: "PUBLIC",
        });
      }
    }
  }

  const created = inserts.length
    ? await prisma.review.createMany({ data: inserts })
    : { count: 0 };
  console.log(JSON.stringify({
    completedDemoBookings: bookings.length,
    createdReviews: created.count,
    existingReviewsSkipped: existing,
    marker: DEMO_REVIEW_PREFIX,
  }, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
