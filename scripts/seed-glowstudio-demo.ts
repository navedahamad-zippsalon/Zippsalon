import "dotenv/config";
import {
  BillingInvoiceStatus,
  InventoryConsumptionUnit,
  InventoryEntityStatus,
  InventoryTransactionType,
  ListingStatus,
  PaymentMethod,
  Prisma,
  ProductStatus,
  ProductType,
} from "@prisma/client";
import { prisma } from "../src/infrastructure/database/prisma";
import {
  generateInvoice,
  recordInvoicePayment,
  updateInvoice,
  type BillingActor,
} from "../src/modules/billing/billing.service";

const OWNER_EMAIL = "glowstudio.demo@zippsalon.test";
const DEMO_MARKER = "DEMO_DATA:glowstudio-v1";
const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

type DemoProduct = {
  name: string;
  category: string;
  openingQuantity: number;
  unit: InventoryConsumptionUnit;
  packageSize: number;
  packageUnit: string;
  costPrice: number;
};

const categories = [
  "Hair Care",
  "Skin Care",
  "Facial Products",
  "Hair Colour",
  "Styling Products",
  "Hygiene and Disposable Items",
] as const;

const products: DemoProduct[] = [
  { name: "Shampoo", category: "Hair Care", openingQuantity: 5000, unit: "ML", packageSize: 500, packageUnit: "ML", costPrice: 180 },
  { name: "Conditioner", category: "Hair Care", openingQuantity: 3000, unit: "ML", packageSize: 500, packageUnit: "ML", costPrice: 190 },
  { name: "Hair Serum", category: "Hair Care", openingQuantity: 2000, unit: "ML", packageSize: 100, packageUnit: "ML", costPrice: 220 },
  { name: "Face Wash", category: "Skin Care", openingQuantity: 3000, unit: "ML", packageSize: 300, packageUnit: "ML", costPrice: 130 },
  { name: "D-Tan Cream", category: "Facial Products", openingQuantity: 2000, unit: "ML", packageSize: 200, packageUnit: "ML", costPrice: 250 },
  { name: "Facial Gel", category: "Facial Products", openingQuantity: 3000, unit: "ML", packageSize: 300, packageUnit: "ML", costPrice: 210 },
  { name: "Facial Bleach", category: "Facial Products", openingQuantity: 1500, unit: "GRAM", packageSize: 250, packageUnit: "GRAM", costPrice: 240 },
  { name: "Cotton", category: "Hygiene and Disposable Items", openingQuantity: 1000, unit: "PIECE", packageSize: 1, packageUnit: "PIECE", costPrice: 40 },
  { name: "Disposable Gloves", category: "Hygiene and Disposable Items", openingQuantity: 500, unit: "PIECE", packageSize: 1, packageUnit: "PIECE", costPrice: 85 },
  { name: "Sanitizer", category: "Hygiene and Disposable Items", openingQuantity: 1000, unit: "ML", packageSize: 500, packageUnit: "ML", costPrice: 95 },
  { name: "Hair Spray", category: "Styling Products", openingQuantity: 2000, unit: "ML", packageSize: 250, packageUnit: "ML", costPrice: 160 },
  { name: "Hair Colour", category: "Hair Colour", openingQuantity: 1500, unit: "GRAM", packageSize: 250, packageUnit: "GRAM", costPrice: 270 },
];

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const roundMoney = (value: number) => Math.round(value * 100) / 100;
const invoiceNumber = (source: "BOOKING" | "INDEPENDENT", number: number) =>
  `DEMO-GLOW-${source === "BOOKING" ? "BKG" : "IND"}-${String(number).padStart(2, "0")}`;

function assertSafeDatabaseTarget() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed Glow Studio demo data in production.");
  }
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) throw new Error("DATABASE_URL is required.");
  const databaseUrl = new URL(rawUrl);
  const databaseName = databaseUrl.pathname.replace(/^\/+/, "").split("?")[0];
  if ((!localHosts.has(databaseUrl.hostname) || databaseName !== "zippsalon")
    && process.env.ALLOW_GLOWSTUDIO_DEMO_SEED !== "true") {
    throw new Error("This seed is restricted to the local zippsalon database. Set ALLOW_GLOWSTUDIO_DEMO_SEED=true only for an explicitly approved non-production target.");
  }
}

async function findOrCreateCategory(ownerId: string, salonId: string, name: string) {
  const existing = await prisma.productCategory.findFirst({
    where: { vendorId: ownerId, salonId, branchId: null, name },
  });
  if (existing) return existing;
  return prisma.productCategory.create({
    data: {
      name,
      slug: `glowstudio-demo-${ownerId.slice(0, 8)}-${slug(name)}`,
      description: `${DEMO_MARKER} inventory category`,
      vendorId: ownerId,
      salonId,
      createdById: ownerId,
      status: InventoryEntityStatus.ACTIVE,
    },
  });
}

async function seedProduct(ownerId: string, salonId: string, categoryId: string, item: DemoProduct) {
  const key = slug(item.name);
  const product = await prisma.product.upsert({
    where: { slug: `glowstudio-demo-${ownerId.slice(0, 8)}-${key}` },
    update: { categoryId, status: ProductStatus.ACTIVE },
    create: {
      name: item.name,
      slug: `glowstudio-demo-${ownerId.slice(0, 8)}-${key}`,
      description: `${DEMO_MARKER} salon-use inventory item`,
      categoryId,
      productType: ProductType.CONSUMABLE,
      status: ProductStatus.ACTIVE,
    },
  });
  const sku = `GLOW-${ownerId.slice(0, 8)}-${key}-${item.packageSize}${item.packageUnit}`.toUpperCase();
  const variant = await prisma.productVariant.upsert({
    where: { sku },
    update: {
      productId: product.id,
      name: `${item.packageSize} ${item.packageUnit}`,
      status: ProductStatus.ACTIVE,
      costPrice: item.costPrice,
      mrp: item.costPrice * 1.6,
      sellingPrice: item.costPrice * 1.3,
      volume: item.packageUnit === "ML" ? item.packageSize : null,
      volumeUnit: item.packageUnit === "ML" ? "ML" : null,
      weight: item.packageUnit === "GRAM" ? item.packageSize : null,
      weightUnit: item.packageUnit === "GRAM" ? "GRAM" : null,
    },
    create: {
      productId: product.id,
      name: `${item.packageSize} ${item.packageUnit}`,
      sku,
      status: ProductStatus.ACTIVE,
      costPrice: item.costPrice,
      mrp: item.costPrice * 1.6,
      sellingPrice: item.costPrice * 1.3,
      volume: item.packageUnit === "ML" ? item.packageSize : null,
      volumeUnit: item.packageUnit === "ML" ? "ML" : null,
      weight: item.packageUnit === "GRAM" ? item.packageSize : null,
      weightUnit: item.packageUnit === "GRAM" ? "GRAM" : null,
    },
  });

  const existingListing = await prisma.vendorProduct.findFirst({
    where: { vendorId: ownerId, productId: product.id, salonId, branchId: null },
  });
  const listing = existingListing
    ? await prisma.vendorProduct.update({
      where: { id: existingListing.id },
      data: { isListed: true, listingStatus: ListingStatus.ACTIVE },
    })
    : await prisma.vendorProduct.create({
      data: {
        vendorId: ownerId,
        productId: product.id,
        salonId,
        branchId: null,
        vendorPrice: item.costPrice,
        sellingPrice: item.costPrice * 1.3,
        isListed: true,
        listingStatus: ListingStatus.ACTIVE,
      },
    });

  const existingStock = await prisma.inventoryStock.findFirst({
    where: { vendorProductId: listing.id, variantId: variant.id, salonId, branchId: null },
  });
  let stock = existingStock;
  if (!stock) {
    const stockQuantity = item.openingQuantity / item.packageSize;
    if (!Number.isInteger(stockQuantity)) {
      throw new Error(`Opening quantity for ${item.name} must be a whole number of configured packages.`);
    }
    stock = await prisma.$transaction(async (tx) => {
      const createdStock = await tx.inventoryStock.create({
        data: {
          vendorProductId: listing.id,
          variantId: variant.id,
          salonId,
          branchId: null,
          quantity: new Prisma.Decimal(stockQuantity),
          reorderLevel: new Prisma.Decimal(Math.max(1, Math.ceil(stockQuantity * 0.1))),
        },
      });
      await tx.inventoryTransaction.create({
        data: {
          stockId: createdStock.id,
          productId: product.id,
          type: InventoryTransactionType.IN,
          quantity: new Prisma.Decimal(stockQuantity),
          unit: item.packageUnit === "PIECE" ? InventoryConsumptionUnit.PIECE : InventoryConsumptionUnit.PACK,
          referenceType: "DEMO_OPENING_STOCK",
          referenceId: `${DEMO_MARKER}:stock:${key}`,
          createdById: ownerId,
          note: `${DEMO_MARKER} opening balance ${item.openingQuantity} ${item.unit} (${stockQuantity} x ${item.packageSize} ${item.packageUnit})`,
        },
      });
      return createdStock;
    });
  }
  return { product, variant, stock };
}

async function seedInventory(ownerId: string, salonId: string, branchIds: string[]) {
  const categoryIds = new Map<string, string>();
  for (const name of categories) {
    const category = await findOrCreateCategory(ownerId, salonId, name);
    categoryIds.set(name, category.id);
  }
  const seededProducts = new Map<string, Awaited<ReturnType<typeof seedProduct>>>();
  for (const item of products) {
    const categoryId = categoryIds.get(item.category);
    if (!categoryId) throw new Error(`Missing demo category ${item.category}.`);
    seededProducts.set(item.name, await seedProduct(ownerId, salonId, categoryId, item));
  }

  const services = await prisma.service.findMany({
    where: { salonId: { in: [salonId, ...branchIds] }, isActive: true },
    select: { id: true, salonId: true, name: true },
  });
  const mappingRules = [
    { match: /hair\s*cut/i, items: [["Hair Serum", 5, "ML"], ["Sanitizer", 2, "ML"]] },
    { match: /(hair wash|hair spa|deep conditioning)/i, items: [["Shampoo", 20, "ML"], ["Conditioner", 15, "ML"]] },
    { match: /facial/i, items: [["Face Wash", 10, "ML"], ["D-Tan Cream", 50, "ML"], ["Facial Gel", 30, "ML"], ["Cotton", 2, "PIECE"]] },
    { match: /(hair\s*colou?r|balayage|root touch)/i, items: [["Hair Colour", 60, "GRAM"], ["Shampoo", 15, "ML"]] },
  ] as const;
  let mappings = 0;
  for (const service of services) {
    const normalizedName = service.name.replace(/demo:.*$/i, "").trim();
    for (const rule of mappingRules) {
      if (!rule.match.test(normalizedName)) continue;
      for (const [productName, quantityPerService, unit] of rule.items) {
        const stock = seededProducts.get(productName)?.stock;
        if (!stock) continue;
        await prisma.serviceInventory.upsert({
          where: { serviceId_stockId: { serviceId: service.id, stockId: stock.id } },
          update: {
            quantityPerService: new Prisma.Decimal(quantityPerService),
            unit: unit as InventoryConsumptionUnit,
            isActive: true,
          },
          create: {
            serviceId: service.id,
            stockId: stock.id,
            quantityPerService: new Prisma.Decimal(quantityPerService),
            unit: unit as InventoryConsumptionUnit,
            isActive: true,
          },
        });
        mappings += 1;
      }
    }
  }
  return { categories: categoryIds.size, products: seededProducts.size, mappings };
}

async function ensureIssuedInvoice(
  invoiceId: string,
  actor: BillingActor,
  number: string,
  invoiceDate: Date,
) {
  let current = await prisma.billingInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
  if (current.status === BillingInvoiceStatus.DRAFT) {
    current = await updateInvoice(invoiceId, actor, { status: BillingInvoiceStatus.ISSUED });
  } else if (current.status !== BillingInvoiceStatus.ISSUED) {
    throw new Error(`Demo invoice ${number} is in unexpected status ${current.status}.`);
  }
  if (current.invoiceNumber === number && current.invoiceDate.getTime() === invoiceDate.getTime()) return current;
  return prisma.billingInvoice.update({
    where: { id: invoiceId },
    data: { invoiceNumber: number, invoiceDate },
  });
}

async function seedBookingInvoices(actor: BillingActor, salonId: string) {
  const bookings = await prisma.booking.findMany({
    where: {
      salonId,
      status: "DONE",
      bookingDate: { lte: new Date() },
      billingInvoice: null,
      customer: { email: { endsWith: ".test" } },
    },
    include: { customer: { select: { email: true } } },
    orderBy: [{ bookingDate: "desc" }, { id: "asc" }],
    take: 3,
  });
  let created = 0;
  let skipped = 0;
  for (const [index, booking] of bookings.entries()) {
    const marker = `${DEMO_MARKER}:booking:${index + 1}`;
    const number = invoiceNumber("BOOKING", index + 1);
    let invoice = await prisma.billingInvoice.findFirst({ where: { salonId, notes: marker } });
    if (!invoice) {
      const linkedInvoice = await prisma.billingInvoice.findUnique({
        where: { bookingId: booking.id },
        select: { id: true },
      });
      if (linkedInvoice) {
        skipped += 1;
        continue;
      }
      invoice = await generateInvoice({
        source: "BOOKING",
        bookingId: booking.id,
        taxType: "CGST_SGST",
        additionalProducts: [],
        notes: marker,
      }, actor);
      created += 1;
    }
    await ensureIssuedInvoice(invoice.id, actor, number, booking.bookingDate);
  }
  return { created, skipped, eligible: bookings.length };
}

async function seedIndependentInvoices(actor: BillingActor, salonId: string, salonIds: string[]) {
  const customers = await prisma.salonCustomer.findMany({
    where: { salonId: { in: salonIds }, user: { email: { endsWith: ".test" } } },
    select: { user: { select: { firstName: true, lastName: true, phone: true, countryCode: true, email: true, address: true } } },
    distinct: ["userId"],
    orderBy: { createdAt: "asc" },
    take: 20,
  });
  const services = await prisma.service.findMany({
    where: { salonId, isActive: true },
    select: { name: true, basePrice: true, category: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  const usableCustomers = customers.map(({ user }) => user).filter((user) => Boolean(user.email && user.phone));
  if (!usableCustomers.length || !services.length) {
    throw new Error("Demo independent invoices require at least one existing test customer and one active salon service.");
  }

  const paymentMethods = [PaymentMethod.CASH, PaymentMethod.UPI, PaymentMethod.CARD, PaymentMethod.OTHER];
  const productItems = [
    { name: "Hair Serum retail add-on", category: "Hair Care", itemType: "PRODUCT" as const, sku: "DEMO-SERUM-ADDON", quantity: 1, unitPrice: 280 },
    { name: "Facial mask add-on", category: "Facial Products", itemType: "PRODUCT" as const, sku: "DEMO-FACIAL-MASK", quantity: 1, unitPrice: 350 },
    { name: "Styling spray retail add-on", category: "Styling Products", itemType: "PRODUCT" as const, sku: "DEMO-STYLE-SPRAY", quantity: 1, unitPrice: 420 },
  ];
  const statuses = ["UNPAID", "UNPAID", "UNPAID", "PARTIAL", "PARTIAL", "PARTIAL", "PAID", "PAID", "PAID"] as const;
  let created = 0;
  for (let index = 0; index < statuses.length; index += 1) {
    const marker = `${DEMO_MARKER}:independent:${String(index + 1).padStart(2, "0")}`;
    const number = invoiceNumber("INDEPENDENT", index + 1);
    let invoice = await prisma.billingInvoice.findFirst({ where: { salonId, notes: marker } });
    const isNew = !invoice;
    if (!invoice) {
      const customer = usableCustomers[index % usableCustomers.length];
      const phone = customer.phone.replace(/[^\d]/g, "");
      const countryCode = customer.countryCode.replace(/[^\d]/g, "");
      const mobile = customer.phone.startsWith("+")
        ? customer.phone
        : `+${countryCode}${phone.startsWith(countryCode) ? phone.slice(countryCode.length) : phone}`;
      const service = services[index % services.length];
      const items: Array<{
        name: string;
        category?: string;
        itemType: "SERVICE" | "PRODUCT";
        sku?: string;
        quantity: number;
        unitPrice: number;
      }> = [{
        name: service.name,
        category: service.category?.name,
        itemType: "SERVICE",
        quantity: index % 4 === 3 ? 2 : 1,
        unitPrice: service.basePrice,
      }];
      if (index % 3 === 1) items.push(productItems[Math.floor(index / 3)]);
      invoice = await generateInvoice({
        source: "INDEPENDENT",
        customer: {
          name: `${customer.firstName} ${customer.lastName ?? ""}`.trim(),
          mobile,
          email: customer.email ?? undefined,
          address: customer.address ?? undefined,
        },
        items,
        taxType: index % 4 === 0 ? "IGST" : "CGST_SGST",
        notes: marker,
      }, actor);
      created += 1;
    }

    const invoiceDate = new Date();
    invoiceDate.setUTCMonth(invoiceDate.getUTCMonth() - (index + 1));
    invoiceDate.setUTCDate(Math.min(15, invoiceDate.getUTCDate()));
    invoice = await ensureIssuedInvoice(invoice.id, actor, number, isNew ? invoiceDate : invoice.invoiceDate);

    const paymentStatus = statuses[index];
    if (paymentStatus === "UNPAID") continue;
    const paymentReference = `${DEMO_MARKER}:payment:${String(index + 1).padStart(2, "0")}`;
    const existingPayment = await prisma.payment.findFirst({ where: { transactionId: paymentReference } });
    if (existingPayment) continue;

    const total = Number(invoice.grandTotal);
    const desiredPaid = paymentStatus === "PAID" ? total : roundMoney(total * 0.45);
    const outstandingToTarget = roundMoney(desiredPaid - Number(invoice.amountPaid));
    if (outstandingToTarget <= 0) continue;
    const payment = await recordInvoicePayment(invoice.id, actor, {
      amount: outstandingToTarget.toFixed(2),
      method: paymentMethods[index % paymentMethods.length],
      transactionId: paymentReference,
    });
    await prisma.payment.update({
      where: { id: payment.id },
      data: { createdAt: invoiceDate, completedAt: invoiceDate },
    });
  }
  return { created, total: statuses.length };
}

async function main() {
  assertSafeDatabaseTarget();
  const owner = await prisma.user.findUnique({
    where: { email: OWNER_EMAIL },
    select: {
      id: true,
      roles: { select: { role: { select: { name: true } } } },
      ownedSalons: {
        where: { isActive: true, parentId: null },
        select: { id: true, name: true, branches: { where: { isActive: true }, select: { id: true } } },
      },
    },
  });
  if (!owner) throw new Error(`Demo owner ${OWNER_EMAIL} was not found.`);
  const roots = owner.ownedSalons;
  if (roots.length !== 1) throw new Error(`Expected one active root salon for ${OWNER_EMAIL}; found ${roots.length}.`);
  const salon = roots[0];
  if (!owner.roles.some(({ role }) => role.name === "VENDOR")) {
    throw new Error(`Demo owner ${OWNER_EMAIL} does not have the Vendor role.`);
  }
  const actor: BillingActor = {
    userId: owner.id,
    roles: owner.roles.map(({ role }) => role.name),
    salonId: salon.id,
  };
  const branchIds = salon.branches.map(({ id }) => id);
  const [inventory, bookingInvoices, independentInvoices] = await Promise.all([
    seedInventory(owner.id, salon.id, branchIds),
    seedBookingInvoices(actor, salon.id),
    seedIndependentInvoices(actor, salon.id, [salon.id, ...branchIds]),
  ]);
  console.log(JSON.stringify({
    salon: { id: salon.id, name: salon.name, branchRecords: branchIds.length },
    inventory,
    bookingInvoices,
    independentInvoices,
    demoInvoicePrefix: "DEMO-GLOW-",
    marker: DEMO_MARKER,
  }, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
