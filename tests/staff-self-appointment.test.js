const test = require("node:test");
const assert = require("node:assert/strict");

const { prisma } = require("../dist/infrastructure/database/prisma");
const { getMyAppointmentDetailsService } = require("../dist/modules/staff/staff.service");

const bookingId = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
const staffId = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
const callerId = "6ba7b812-9dad-11d1-80b4-00c04fd430c8";

function mockPrisma(overrides = {}) {
  const originals = {
    staffFindMany: prisma.salonStaff.findMany,
    bookingFindFirst: prisma.booking.findFirst,
    bookingCount: prisma.booking.count,
  };
  prisma.salonStaff.findMany = overrides.staffFindMany ?? (async () => [{ id: staffId }]);
  prisma.booking.findFirst = overrides.bookingFindFirst ?? (async () => ({
    id: bookingId,
    staffId,
    bookingDate: new Date("2026-04-04T06:00:00.000Z"),
    status: "CONFIRMED",
    bookingSource: "WEB",
    medium: "APP",
    finalAmount: 120,
    customer: { id: callerId, firstName: "Ravi", lastName: "Kumar", phone: "+919876543210" },
    services: [
      {
        id: "service-1",
        name: "Haircut",
        price: 100,
        quantity: 1,
        status: "COMPLETED",
        service: { baseDuration: 45 },
        combo: null,
        staffCommissionTransaction: { commissionAmount: 25, payoutStatus: "PENDING" },
      },
      {
        id: "service-2",
        name: "Wash",
        price: 20,
        quantity: 1,
        status: "COMPLETED",
        service: { baseDuration: 30 },
        combo: null,
        staffCommissionTransaction: { commissionAmount: 7, payoutStatus: "REVERSED" },
      },
    ],
    payments: [{ method: "CARD", status: "COMPLETED", createdAt: new Date() }],
  }));
  prisma.booking.count = overrides.bookingCount ?? (async () => 3);

  return () => {
    prisma.salonStaff.findMany = originals.staffFindMany;
    prisma.booking.findFirst = originals.bookingFindFirst;
    prisma.booking.count = originals.bookingCount;
  };
}

test("staff self-service appointment returns the requested private appointment shape", async () => {
  const restore = mockPrisma();
  try {
    const result = await getMyAppointmentDetailsService(callerId, bookingId);

    assert.deepEqual(result, {
      id: bookingId,
      customer: { name: "Ravi Kumar", phoneMasked: "+91******3210", completedVisits: 3 },
      services: [
        { id: "service-1", name: "Haircut", price: 100, quantity: 1 },
        { id: "service-2", name: "Wash", price: 20, quantity: 1 },
      ],
      date: "2026-04-04",
      start: "11:30",
      end: "12:45",
      durationMinutes: 75,
      amount: 120,
      myCommission: 25,
      paymentMethod: "CARD",
      source: "WEB",
      status: "CONFIRMED",
      actions: { canStart: true, canComplete: false },
    });
  } finally {
    restore();
  }
});

test("appointment lookup is limited to the caller's active staff records and hides other bookings as 404", async () => {
  let bookingQuery;
  const restore = mockPrisma({
    staffFindMany: async (query) => {
      assert.deepEqual(query.where, { userId: callerId, isActive: true });
      return [{ id: staffId }];
    },
    bookingFindFirst: async (query) => {
      bookingQuery = query;
      return null;
    },
  });

  try {
    await assert.rejects(getMyAppointmentDetailsService(callerId, bookingId), (error) => {
      assert.equal(error.status, 404);
      assert.equal(error.code, "BOOKING_NOT_FOUND");
      return true;
    });
    assert.deepEqual(bookingQuery.where, { id: bookingId, staffId: { in: [staffId] } });
  } finally {
    restore();
  }
});
