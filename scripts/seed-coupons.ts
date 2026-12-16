import "dotenv/config";
import { CouponCustomerEligibility, CouponDiscountType, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Coupon demo seeding requires NODE_ENV=development.");
  }

  const [admin, salon, customers] = await Promise.all([
    prisma.user.findFirst({
      where: { roles: { some: { role: { name: "ADMIN" } } } },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.salon.findFirst({
      where: { parentId: null },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.user.findMany({
      where: { roles: { some: { role: { name: "CUSTOMER" } } } },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: 2,
    }),
  ]);
  if (!admin) throw new Error("Create an ADMIN user before seeding development coupons.");
  if (!salon) throw new Error("Create a salon before seeding the salon-specific development coupon.");
  if (!customers.length) throw new Error("Create a CUSTOMER user before seeding the customer-specific development coupon.");

  const now = new Date();
  const activeStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const activeEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const samples = [
    {
      code: "WELCOME20",
      title: "Welcome Discount",
      discountType: CouponDiscountType.PERCENTAGE,
      discountValue: 20,
      maximumDiscount: 200,
      minimumOrderAmount: 500,
      usageLimit: 1000,
      usagePerCustomer: 1,
      customerEligibility: CouponCustomerEligibility.NEW_CUSTOMERS,
      isActive: true,
      startAt: activeStart,
      endAt: activeEnd,
      salonIds: [],
      customerIds: [],
    },
    {
      code: "FLAT100",
      title: "Flat ₹100 Off",
      discountType: CouponDiscountType.FIXED,
      discountValue: 100,
      maximumDiscount: null,
      minimumOrderAmount: 499,
      usageLimit: 500,
      usagePerCustomer: 2,
      customerEligibility: CouponCustomerEligibility.ALL,
      isActive: true,
      startAt: activeStart,
      endAt: activeEnd,
      salonIds: [],
      customerIds: [],
    },
    {
      code: "SALON50",
      title: "Salon Special",
      discountType: CouponDiscountType.FIXED,
      discountValue: 50,
      maximumDiscount: null,
      minimumOrderAmount: 300,
      usageLimit: 100,
      usagePerCustomer: 1,
      customerEligibility: CouponCustomerEligibility.ALL,
      isActive: true,
      startAt: activeStart,
      endAt: activeEnd,
      salonIds: [salon.id],
      customerIds: [],
    },
    {
      code: "VIP30",
      title: "Exclusive VIP Offer",
      discountType: CouponDiscountType.PERCENTAGE,
      discountValue: 30,
      maximumDiscount: 500,
      minimumOrderAmount: 1000,
      usageLimit: 100,
      usagePerCustomer: 1,
      customerEligibility: CouponCustomerEligibility.SELECTED_CUSTOMERS,
      isActive: true,
      startAt: activeStart,
      endAt: activeEnd,
      salonIds: [],
      customerIds: customers.map(({ id }) => id),
    },
    {
      code: "EXPIRED10",
      title: "Expired Offer",
      discountType: CouponDiscountType.PERCENTAGE,
      discountValue: 10,
      maximumDiscount: null,
      minimumOrderAmount: 200,
      usageLimit: null,
      usagePerCustomer: null,
      customerEligibility: CouponCustomerEligibility.ALL,
      isActive: false,
      startAt: yesterday,
      endAt: yesterday,
      salonIds: [],
      customerIds: [],
    },
  ];

  await prisma.$transaction(async (tx) => {
    for (const sample of samples) {
      const { salonIds, customerIds, ...couponData } = sample;
      const existing = await tx.coupon.findFirst({
        where: { ownerType: "ADMIN", ownerId: admin.id, code: sample.code },
        select: { id: true },
      });
      const coupon = existing
        ? await tx.coupon.update({ where: { id: existing.id }, data: { ...couponData, salonId: null, branchId: null, serviceId: null } })
        : await tx.coupon.create({
          data: {
            ...couponData,
            ownerType: "ADMIN",
            ownerId: admin.id,
            salonId: null,
            branchId: null,
            serviceId: null,
          },
        });
      await Promise.all([
        tx.couponSalon.deleteMany({ where: { couponId: coupon.id } }),
        tx.couponCustomer.deleteMany({ where: { couponId: coupon.id } }),
      ]);
      if (salonIds.length) {
        await tx.couponSalon.createMany({ data: salonIds.map((salonId) => ({ couponId: coupon.id, salonId })) });
      }
      if (customerIds.length) {
        await tx.couponCustomer.createMany({ data: customerIds.map((customerId) => ({ couponId: coupon.id, customerId })) });
      }
      console.log(`Seeded ${sample.code}`);
    }
  });
}

main()
  .catch((error) => {
    console.error("Development coupon seeding failed.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
