const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const { bookingService } = require("../dist/modules/booking/booking.service");
const { searchBillingCustomers } = require("../dist/modules/billing/billing.service");
const { localDateTimeToUtc, getLocalDateTimeParts } = require("../dist/modules/salon/branch-working-hours");
const { customerDiscoveryConfig } = require("../dist/config/customer-discovery");
const app = require("../dist/app").default;

const prisma = new PrismaClient();

function shiftDate(date, offset) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

test("booking list sorts by creation time before pagination by default", async (t) => {
  const suffix = crypto.randomUUID();
  const bookingIds = [];
  let salonId;
  let branchId;
  let server;
  const admin = await prisma.user.findFirst({
    where: { isActive: true, roles: { some: { role: { name: "ADMIN" } } } },
    select: { id: true },
  });
  if (!admin) {
    await prisma.$disconnect();
    return t.skip("An Admin fixture is required");
  }

  try {
    const salon = await prisma.salon.create({
      data: { name: `Booking sorting ${suffix}`, ownerId: admin.id, timings: {} },
      select: { id: true },
    });
    salonId = salon.id;
    const branch = await prisma.salon.create({
      data: { name: `Booking sorting branch ${suffix}`, ownerId: admin.id, parentId: salon.id, timings: {} },
      select: { id: true },
    });
    branchId = branch.id;

    const timeZone = customerDiscoveryConfig.timeZone;
    const today = getLocalDateTimeParts(new Date(), timeZone).date;
    const searchTerm = `Booking sorting ${suffix}`;
    const fixtures = [
      { date: shiftDate(today, 1), time: "11:00", createdAgoMs: 5000, status: "PENDING" },
      { date: today, time: "19:00", createdAgoMs: 4000, status: "CONFIRMED" },
      { date: today, time: "17:00", createdAgoMs: 2000, status: "DONE" },
      { date: today, time: "17:00", createdAgoMs: 1000, status: "CONFIRMED" },
      { date: today, time: "11:00", createdAgoMs: 3000, status: "PENDING" },
      { date: shiftDate(today, -1), time: "19:00", createdAgoMs: 0, status: "CANCELLED" },
    ];
    const createdBookings = await Promise.all(fixtures.map(({ date, time, createdAgoMs, status }) =>
      prisma.booking.create({
        data: {
          salonId,
          branchId,
          customerId: admin.id,
          bookingDate: localDateTimeToUtc(date, time, timeZone),
          createdAt: new Date(Date.now() - createdAgoMs),
          status,
          totalAmount: 100,
          finalAmount: 100,
          services: { create: { name: searchTerm, price: 100 } },
        },
        select: { id: true },
      }),
    ));
    bookingIds.push(...createdBookings.map(({ id }) => id));
    const billingBookingNumber = `BILLING-SEARCH-${suffix}`;
    const billingBooking = await prisma.booking.create({
      data: {
        salonId,
        customerId: admin.id,
        bookingNumber: billingBookingNumber,
        bookingDate: localDateTimeToUtc(shiftDate(today, 1), "14:30", timeZone),
        status: "PENDING",
        totalAmount: 100,
        finalAmount: 100,
        services: { create: { name: `Billing search ${suffix}`, price: 100 } },
      },
      select: { id: true },
    });
    bookingIds.push(billingBooking.id);
    await prisma.salonCustomer.upsert({
      where: { salonId_userId: { salonId, userId: admin.id } },
      create: { salonId, userId: admin.id },
      update: {},
    });
    const billingSearch = await searchBillingCustomers(
      { search: billingBookingNumber, salonId, page: 1, limit: 10 },
      { userId: admin.id, roles: ["ADMIN"] },
    );
    assert.equal(billingSearch.customers[0].id, admin.id);
    assert.ok(billingSearch.bookingContext.upcomingBookings.some(
      ({ bookingNumber }) => bookingNumber === billingBookingNumber,
    ));
    const ids = createdBookings.map(({ id }) => id);
    const filters = { branchId, customerId: admin.id, search: searchTerm };

    const firstPage = await bookingService.getAllBookings(salonId, { ...filters, page: 1, limit: 2 });
    assert.deepEqual(firstPage.bookings.map(({ id }) => id), [ids[5], ids[3]]);
    assert.equal(firstPage.bookings[0].startTime.getTime(), firstPage.bookings[0].bookingDate.getTime());
    assert.equal(
      firstPage.bookings[0].endTime.getTime() - firstPage.bookings[0].startTime.getTime(),
      customerDiscoveryConfig.bookingSlotIntervalMinutes * 60_000,
    );
    assert.equal(firstPage.bookings[0].appointmentLocalDate, shiftDate(today, -1));
    const secondPage = await bookingService.getAllBookings(salonId, { ...filters, page: 2, limit: 2 });
    assert.deepEqual(secondPage.bookings.map(({ id }) => id), [ids[2], ids[4]]);
    const thirdPage = await bookingService.getAllBookings(salonId, { ...filters, page: 3, limit: 2 });
    assert.deepEqual(thirdPage.bookings.map(({ id }) => id), [ids[1], ids[0]]);

    const todayBookings = await bookingService.getAllBookings(salonId, {
      ...filters,
      startDate: today,
      endDate: today,
    });
    assert.deepEqual(todayBookings.bookings.map(({ id }) => id), [ids[3], ids[2], ids[4], ids[1]]);
    const confirmedBookings = await bookingService.getAllBookings(salonId, { ...filters, bookingStatus: "CONFIRMED" });
    assert.deepEqual(confirmedBookings.bookings.map(({ id }) => id), [ids[3], ids[1]]);
    const ascending = await bookingService.getAllBookings(salonId, {
      ...filters,
      startDate: today,
      endDate: today,
      sortBy: "bookingDate",
      sortOrder: "asc",
    });
    assert.deepEqual(ascending.bookings.map(({ id }) => id), [ids[4], ids[2], ids[3], ids[1]]);

    await prisma.booking.update({
      where: { id: ids[0] },
      data: { bookingDate: localDateTimeToUtc(shiftDate(today, 2), "10:00", timeZone) },
    });
    const afterReschedule = await bookingService.getAllBookings(salonId, filters);
    assert.deepEqual(afterReschedule.bookings.map(({ id }) => id), [ids[5], ids[3], ids[2], ids[4], ids[1], ids[0]]);

    const tieSearch = `${searchTerm} tie`;
    const tieIds = [crypto.randomUUID(), crypto.randomUUID()].sort();
    const tiedBookingDate = localDateTimeToUtc(today, "15:00", timeZone);
    const tiedCreatedAt = new Date("2026-01-01T00:00:00.000Z");
    for (const id of tieIds) {
      await prisma.booking.create({
        data: {
          id,
          salonId,
          branchId,
          customerId: admin.id,
          bookingDate: tiedBookingDate,
          createdAt: tiedCreatedAt,
          status: "CONFIRMED",
          totalAmount: 100,
          finalAmount: 100,
          services: { create: { name: tieSearch, price: 100 } },
        },
        select: { id: true },
      });
      bookingIds.push(id);
    }
    const tiedBookings = await bookingService.getAllBookings(salonId, {
      ...filters,
      search: tieSearch,
    });
    assert.deepEqual(tiedBookings.bookings.map(({ id }) => id), [...tieIds].reverse());
    const tiedFirstPage = await bookingService.getAllBookings(salonId, {
      ...filters,
      search: tieSearch,
      page: 1,
      limit: 1,
    });
    const tiedSecondPage = await bookingService.getAllBookings(salonId, {
      ...filters,
      search: tieSearch,
      page: 2,
      limit: 1,
    });
    assert.deepEqual(
      [...tiedFirstPage.bookings, ...tiedSecondPage.bookings].map(({ id }) => id),
      [...tieIds].reverse(),
    );

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/bookings?salonId=${salonId}&branchId=${branchId}&customerId=${admin.id}&search=${encodeURIComponent(searchTerm)}&page=1&limit=2`,
      {
        headers: {
          Authorization: `Bearer ${jwt.sign({ userId: admin.id, roles: ["ADMIN"] }, process.env.JWT_SECRET || "your-jwt-secret")}`,
        },
      },
    );
    assert.equal(response.status, 200);
    const responseData = (await response.json()).data;
    assert.deepEqual(responseData.bookings.map(({ id }) => id), [ids[5], ids[3]]);
    assert.equal(responseData.bookings[0].startTime, responseData.bookings[0].bookingDate);
    assert.equal(responseData.bookings[0].appointmentLocalDate, shiftDate(today, -1));
    assert.equal(
      Date.parse(responseData.bookings[0].endTime) - Date.parse(responseData.bookings[0].startTime),
      customerDiscoveryConfig.bookingSlotIntervalMinutes * 60_000,
    );
    assert.equal(responseData.meta.page, 1);
    assert.equal(responseData.meta.limit, 2);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (bookingIds.length) await prisma.booking.deleteMany({ where: { id: { in: bookingIds } } });
    if (branchId) await prisma.salon.deleteMany({ where: { id: branchId } });
    if (salonId) await prisma.salon.deleteMany({ where: { id: salonId } });
    await prisma.$disconnect();
  }
});
