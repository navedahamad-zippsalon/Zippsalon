const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const app = require("../dist/app").default;

test("booking check-in records its actor without consuming inventory or changing booking details", async (t) => {
  const prisma = new PrismaClient();
  const server = http.createServer(app);
  const suffix = crypto.randomUUID();
  let salonId;
  const bookingIds = [];

  try {
    const admin = await prisma.user.findFirst({
      where: { isActive: true, roles: { some: { role: { name: "ADMIN" } } } },
      include: { roles: { include: { role: true } } },
    });
    if (!admin) return t.skip("An active Admin fixture is required for booking check-in API tests");

    await prisma.salon.create({
      data: {
        name: `Check-in Test ${suffix}`,
        ownerId: admin.id,
        timings: {
          MONDAY: { isOpen: true, openTime: "00:00", closeTime: "23:59" },
          TUESDAY: { isOpen: true, openTime: "00:00", closeTime: "23:59" },
          WEDNESDAY: { isOpen: true, openTime: "00:00", closeTime: "23:59" },
          THURSDAY: { isOpen: true, openTime: "00:00", closeTime: "23:59" },
          FRIDAY: { isOpen: true, openTime: "00:00", closeTime: "23:59" },
          SATURDAY: { isOpen: true, openTime: "00:00", closeTime: "23:59" },
          SUNDAY: { isOpen: true, openTime: "00:00", closeTime: "23:59" },
        },
      },
      select: { id: true },
    }).then((salon) => { salonId = salon.id; });

    const createBooking = async (status, bookingNumber) => {
      const booking = await prisma.booking.create({
        data: {
          salonId,
          customerId: admin.id,
          bookingNumber: `${bookingNumber}-${suffix}`,
          bookingDate: new Date("2099-12-31T12:00:00.000Z"),
          status,
          totalAmount: 125,
          finalAmount: 125,
          notes: "Keep these booking notes",
          services: { create: { name: "Unconfigured service", price: 125, quantity: 1 } },
        },
        include: { services: true },
      });
      bookingIds.push(booking.id);
      return booking;
    };

    const confirmedBooking = await createBooking("CONFIRMED", "CHECKIN-CONFIRMED");
    const pendingBooking = await createBooking("PENDING", "CHECKIN-PENDING");
    const token = jwt.sign(
      { userId: admin.id, roles: admin.roles.map(({ role }) => role.name) },
      process.env.JWT_SECRET || "your-jwt-secret",
    );
    await new Promise((resolve) => server.listen(0, resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const request = async (bookingId, authorized = true) => {
      const response = await fetch(`${baseUrl}/api/v1/bookings/${bookingId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(authorized ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status: "CHECKED_IN" }),
      });
      return { status: response.status, body: await response.json() };
    };

    assert.equal((await request(confirmedBooking.id, false)).status, 401);
    const checkedIn = await request(confirmedBooking.id);
    assert.equal(checkedIn.status, 200, JSON.stringify(checkedIn.body));
    assert.equal(checkedIn.body.success, true);
    assert.equal(checkedIn.body.message, "Customer checked in successfully");
    assert.equal(checkedIn.body.data.status, "CHECKED_IN");
    assert.ok(checkedIn.body.data.checkedInAt);
    assert.equal(checkedIn.body.data.checkedInById, admin.id);

    const savedBooking = await prisma.booking.findUnique({
      where: { id: confirmedBooking.id },
      include: { services: true, inventoryConsumption: true },
    });
    assert.equal(savedBooking.notes, "Keep these booking notes");
    assert.equal(savedBooking.bookingDate.toISOString(), confirmedBooking.bookingDate.toISOString());
    assert.equal(savedBooking.totalAmount, 125);
    assert.equal(savedBooking.finalAmount, 125);
    assert.equal(savedBooking.services.length, 1);
    assert.equal(savedBooking.services[0].name, "Unconfigured service");
    assert.equal(savedBooking.inventoryConsumption, null);
    assert.equal(await prisma.inventoryTransaction.count({ where: { bookingId: confirmedBooking.id } }), 0);
    assert.equal(await prisma.billingInvoice.count({ where: { bookingId: confirmedBooking.id } }), 0);

    const duplicate = await request(confirmedBooking.id);
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, "BOOKING_ALREADY_CHECKED_IN");
    const invalidTransition = await request(pendingBooking.id);
    assert.equal(invalidTransition.status, 409);
    assert.equal(invalidTransition.body.code, "INVALID_BOOKING_STATUS_TRANSITION");
    const notFound = await request(crypto.randomUUID());
    assert.equal(notFound.status, 404);
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    if (bookingIds.length) await prisma.booking.deleteMany({ where: { id: { in: bookingIds } } });
    if (salonId) await prisma.salon.delete({ where: { id: salonId } });
    await prisma.$disconnect();
  }
});

test("starting a booking keeps its staff busy until service completion", async (t) => {
  const prisma = new PrismaClient();
  const server = http.createServer(app);
  const suffix = crypto.randomUUID();
  let salonId;
  let staffId;
  let bookingId;

  try {
    const admin = await prisma.user.findFirst({
      where: { isActive: true, roles: { some: { role: { name: "ADMIN" } } } },
      include: { roles: { include: { role: true } } },
    });
    if (!admin) return t.skip("An active Admin fixture is required for booking service API tests");

    const timings = Object.fromEntries(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]
      .map((day) => [day, { isOpen: true, openTime: "00:00", closeTime: "23:59" }]));
    const salon = await prisma.salon.create({
      data: { name: `Service Test ${suffix}`, ownerId: admin.id, timings },
      select: { id: true },
    });
    salonId = salon.id;
    const staff = await prisma.salonStaff.create({
      data: { userId: admin.id, salonId },
      select: { id: true },
    });
    staffId = staff.id;
    const booking = await prisma.booking.create({
      data: {
        salonId,
        customerId: admin.id,
        staffId,
        bookingNumber: `SERVICE-${suffix}`,
        bookingDate: new Date("2099-12-31T12:00:00.000Z"),
        status: "CHECKED_IN",
        totalAmount: 125,
        finalAmount: 125,
        services: { create: { name: "Service lifecycle test", price: 125, quantity: 1, status: "PENDING" } },
      },
      include: { services: true },
    });
    bookingId = booking.id;

    const token = jwt.sign(
      { userId: admin.id, roles: admin.roles.map(({ role }) => role.name) },
      process.env.JWT_SECRET || "your-jwt-secret",
    );
    await new Promise((resolve) => server.listen(0, resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const request = async (status) => {
      const response = await fetch(`${baseUrl}/api/v1/bookings/${bookingId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      return { status: response.status, body: await response.json() };
    };

    const started = await request("IN_PROGRESS");
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.data.status, "IN_PROGRESS");
    const busyStaff = await prisma.salonStaff.findUnique({ where: { id: staffId } });
    assert.equal(busyStaff.availabilityStatus, "BUSY");
    assert.equal(busyStaff.availabilityStatusBeforeBusy, "ACTIVE");
    assert.equal((await prisma.bookingService.findMany({ where: { bookingId } }))[0].status, "PENDING");

    const completed = await request("DONE");
    assert.equal(completed.status, 200, JSON.stringify(completed.body));
    assert.equal(completed.body.data.status, "DONE");
    const availableStaff = await prisma.salonStaff.findUnique({ where: { id: staffId } });
    assert.equal(availableStaff.availabilityStatus, "ACTIVE");
    assert.equal(availableStaff.availabilityStatusBeforeBusy, null);
    assert.equal((await prisma.bookingService.findMany({ where: { bookingId } }))[0].status, "COMPLETED");
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    if (bookingId) await prisma.booking.delete({ where: { id: bookingId } });
    if (staffId) await prisma.salonStaff.delete({ where: { id: staffId } });
    if (salonId) await prisma.salon.delete({ where: { id: salonId } });
    await prisma.$disconnect();
  }
});
