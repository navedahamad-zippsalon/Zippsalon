import { InventoryDailyReportStatus, Prisma } from "@prisma/client";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { prisma } from "../../infrastructure/database/prisma";
import logger from "../../infrastructure/logger/logger";
import { enqueue } from "../whatsapp/workers/queue";

type ReportActor = { userId: string; roles: string[] };
type DateParts = { year: number; month: number; day: number; hour: number; minute: number };
type ReportPeriod = "MORNING" | "EVENING";

const isAdmin = (roles: string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
const formatDate = (parts: DateParts) =>
  `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;

function zonedParts(date: Date, timeZone: string): DateParts {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

export function getInventoryReportScheduleState(date: Date, timeZone: string, reportTime = "21:00") {
  const local = zonedParts(date, timeZone);
  const [hour, minute] = reportTime.split(":").map(Number);
  return { ...local, reportDate: formatDate(local), due: local.hour === hour && local.minute === minute };
}

function zonedDateTimeToUtc(parts: DateParts, timeZone: string): Date {
  const target = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  let value = target;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = zonedParts(new Date(value), timeZone);
    const represented = Date.UTC(current.year, current.month - 1, current.day, current.hour, current.minute);
    value += target - represented;
  }
  return new Date(value);
}

function dayBounds(date: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const start = zonedDateTimeToUtc({ year, month, day, hour: 0, minute: 0 }, timeZone);
  const endDate = new Date(Date.UTC(year, month - 1, day + 1));
  const end = zonedDateTimeToUtc({
    year: endDate.getUTCFullYear(),
    month: endDate.getUTCMonth() + 1,
    day: endDate.getUTCDate(),
    hour: 0,
    minute: 0,
  }, timeZone);
  return { start, end };
}

function previousCalendarDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const previous = new Date(Date.UTC(year, month - 1, day - 1));
  return formatDate({
    year: previous.getUTCFullYear(),
    month: previous.getUTCMonth() + 1,
    day: previous.getUTCDate(),
    hour: 0,
    minute: 0,
  });
}

async function getProductConsumptionOption(salonId: string, scopeKey: string) {
  const rows = await prisma.$queryRaw<Array<{ includeProductConsumption: boolean }>>(Prisma.sql`
    SELECT "includeProductConsumption"
    FROM "InventoryDailyReportSetting"
    WHERE "salonId" = ${salonId} AND "scopeKey" = ${scopeKey}
    LIMIT 1
  `);
  return rows[0]?.includeProductConsumption ?? true;
}

export function getInventoryReportDate(period: ReportPeriod, localDate: string) {
  return period === "MORNING" ? previousCalendarDate(localDate) : localDate;
}

async function assertReportAccess(salonId: string, actor: ReportActor) {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { id: true, ownerId: true, parentId: true, name: true, parent: { select: { ownerId: true } } },
  });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  if (isAdmin(actor.roles)) return salon;
  const ownerId = salon.parent?.ownerId ?? salon.ownerId;
  if (actor.roles.includes("VENDOR") && ownerId === actor.userId) return salon;
  if (await hasSalonPermission(salon.id, actor.userId, actor.roles)) return salon;
  throw { status: 403, code: "INVENTORY_REPORT_ACCESS_DENIED", message: "You do not have access to this salon's inventory reports." };
}

export function inventoryTransactionStockDelta(type: string, quantity: Prisma.Decimal, previous?: Prisma.Decimal | null, updated?: Prisma.Decimal | null) {
  const absolute = quantity.abs();
  if (type === "RESERVED" || type === "RELEASED") return new Prisma.Decimal(0);
  if (type === "IN" || type === "OPENING_STOCK" || type === "PURCHASE" || type === "RETURN" || type === "REVERSAL") return absolute;
  if (type === "OUT" || type === "SERVICE_CONSUMPTION" || type === "DEFAULT_CONSUMPTION" || type === "EXTRA_CONSUMPTION" || type === "WASTAGE") return absolute.negated();
  if (previous != null && updated != null) return updated.minus(previous);
  return quantity;
}

function formatReportMessages(report: {
  salonName: string;
  date: string;
  period?: ReportPeriod;
  totalCustomers: number;
  totalServices: number;
  includeLowStockAlerts?: boolean;
  includeDailyServiceSummary?: boolean;
  includeProductConsumption?: boolean;
  products: Array<{ name: string; opening: string; received: string; returned: string; reversed: string; consumed: string; wastage: string; stockOut: string; closing: string; unit: string; lowStock: boolean }>;
  services: Array<{ serviceName: string; productName: string; quantity: string; unit: string }>;
  staff: Array<{ staffName: string; productName: string; quantity: string; unit: string }>;
}) {
  const includeLowStockAlerts = report.includeLowStockAlerts !== false;
  const includeDailyServiceSummary = report.includeDailyServiceSummary !== false;
  const includeProductConsumption = report.includeProductConsumption !== false;
  const periodLabel = report.period === "MORNING" ? "MORNING" : "EVENING";
  const dayLabel = report.period === "MORNING" ? "Previous Day" : "Today's";
  const header = [
    `ZIPPSALON - ${periodLabel} INVENTORY REPORT`,
    `Salon: ${report.salonName}`,
    `${report.period === "MORNING" ? "Report Date" : "Date"}: ${report.date}`,
    "",
    ...(includeDailyServiceSummary
      ? [`${dayLabel} Summary:`, `Total Customers: ${report.totalCustomers}`, `Services Completed: ${report.totalServices}`]
      : []),
    "",
    ...(includeProductConsumption
      ? [report.period === "MORNING" ? "Previous Day Inventory Utilization:" : "Today's Products Utilized:"]
      : []),
  ];
  const headerText = header.join("\n");
  const blocks = includeProductConsumption ? report.products.map((product) => [
    product.name,
    `Opening: ${product.opening} ${product.unit} | Received: ${product.received} ${product.unit} | Returned: ${product.returned} ${product.unit}`,
    `Consumed: ${product.consumed} ${product.unit} | Wastage: ${product.wastage} ${product.unit} | Stock out: ${product.stockOut} ${product.unit} | Closing: ${product.closing} ${product.unit}`,
    ...(includeLowStockAlerts && product.lowStock ? [`LOW STOCK: ${product.closing} ${product.unit} remaining.`] : []),
  ].join("\n")) : [];
  if (includeProductConsumption) {
    blocks.push(`Total Inventory Products Used: ${report.products.filter((product) => Number(product.consumed) > 0).length}`);
  }
  if (includeDailyServiceSummary) {
    blocks.push(
      "",
      "Service-wise consumption:",
      ...report.services.map((item) => `- ${item.serviceName}: ${item.quantity} ${item.unit} ${item.productName}`),
      "",
      "Staff-wise consumption:",
      ...report.staff.map((item) => `- ${item.staffName}: ${item.quantity} ${item.unit} ${item.productName}`),
    );
  }
  const maxBodyVariableLength = 900;
  const blockLimit = maxBodyVariableLength - headerText.length - 40;
  const groups: string[][] = [];
  let group: string[] = [];
  let groupLength = 0;
  for (const originalBlock of blocks) {
    const block = originalBlock.length > blockLimit ? `${originalBlock.slice(0, blockLimit - 3)}...` : originalBlock;
    if (group.length && groupLength + block.length + 2 > blockLimit) {
      groups.push(group);
      group = [];
      groupLength = 0;
    }
    group.push(block);
    groupLength += block.length + (group.length > 1 ? 2 : 0);
  }
  if (group.length) groups.push(group);
  if (!groups.length) groups.push(["No inventory movement recorded today."]);
  return groups.map((items, index) => {
    const part = groups.length > 1 ? `Part ${index + 1}/${groups.length}\n` : "";
    return `${headerText}\n\n${part}${items.join("\n\n")}`;
  });
}

async function buildDailyReport(
  salonId: string,
  reportDate: string,
  timeZone: string,
  options: { branchId?: string | null; includeLowStockAlerts?: boolean; includeDailyServiceSummary?: boolean; includeProductConsumption?: boolean; period?: ReportPeriod } = {},
) {
  const salon = await prisma.salon.findUnique({ where: { id: salonId }, select: { id: true, name: true, parentId: true } });
  if (!salon) throw new Error("INVENTORY_REPORT_SALON_NOT_FOUND");
  const parentSalonId = salon.parentId ?? salon.id;
  const selectedBranch = options.branchId
    ? await prisma.salon.findFirst({ where: { id: options.branchId, parentId: parentSalonId }, select: { id: true, name: true } })
    : null;
  if (options.branchId && !selectedBranch) {
    throw { status: 400, code: "INVALID_REPORT_BRANCH", message: "Selected branch does not belong to this salon." };
  }
  const { start, end } = dayBounds(reportDate, timeZone);
  const generatedAt = new Date();
  const stocks = await prisma.inventoryStock.findMany({
    where: {
      salonId: parentSalonId,
      ...(selectedBranch ? { branchId: selectedBranch.id } : salon.parentId ? { branchId: salon.id } : {}),
    },
    include: {
      branch: { select: { id: true, name: true } },
      variant: { include: { product: { select: { id: true, name: true } } } },
    },
    orderBy: [{ branchId: "asc" }, { id: "asc" }],
  });
  const stockIds = stocks.map(({ id }) => id);
  const allTransactions = stockIds.length ? await prisma.inventoryTransaction.findMany({
    where: { stockId: { in: stockIds }, createdAt: { gte: start, lte: generatedAt } },
    include: {
      service: { select: { id: true, name: true } },
      stock: { include: { variant: { include: { product: { select: { name: true } } } } } },
    },
    orderBy: { createdAt: "asc" },
  }) : [];
  const transactions = allTransactions.filter((transaction) => transaction.createdAt < end);
  const staffIds = [...new Set(transactions.map(({ staffId }) => staffId).filter((id): id is string => Boolean(id)))];
  const staff = staffIds.length ? await prisma.salonStaff.findMany({
    where: { id: { in: staffIds } },
    include: { user: { select: { firstName: true, lastName: true } } },
  }) : [];
  const staffNames = new Map(staff.map((person) => [person.id, `${person.user.firstName} ${person.user.lastName ?? ""}`.trim()]));
  const transactionsByStock = new Map<string, typeof transactions>();
  const allTransactionsByStock = new Map<string, typeof allTransactions>();
  for (const transaction of transactions) {
    transactionsByStock.set(transaction.stockId, [...(transactionsByStock.get(transaction.stockId) ?? []), transaction]);
  }
  for (const transaction of allTransactions) {
    allTransactionsByStock.set(transaction.stockId, [...(allTransactionsByStock.get(transaction.stockId) ?? []), transaction]);
  }
  const products = stocks.map((stock) => {
    const productTransactions = transactionsByStock.get(stock.id) ?? [];
    const allProductTransactions = allTransactionsByStock.get(stock.id) ?? [];
    let netSinceOpening = new Prisma.Decimal(0);
    let dailyNet = new Prisma.Decimal(0);
    const sums: Record<string, Prisma.Decimal> = {
      received: new Prisma.Decimal(0),
      returned: new Prisma.Decimal(0),
      reversed: new Prisma.Decimal(0),
      consumed: new Prisma.Decimal(0),
      wastage: new Prisma.Decimal(0),
      stockOut: new Prisma.Decimal(0),
    };
    for (const transaction of productTransactions) {
      const quantity = new Prisma.Decimal(transaction.quantity);
      dailyNet = dailyNet.plus(inventoryTransactionStockDelta(transaction.type, quantity, transaction.previousQuantity, transaction.updatedQuantity));
      if (transaction.type === "PURCHASE" || transaction.type === "IN" || transaction.type === "OPENING_STOCK") sums.received = sums.received.plus(quantity.abs());
      if (transaction.type === "RETURN") sums.returned = sums.returned.plus(quantity.abs());
      if (transaction.type === "REVERSAL") sums.reversed = sums.reversed.plus(quantity.abs());
      if (["SERVICE_CONSUMPTION", "DEFAULT_CONSUMPTION", "EXTRA_CONSUMPTION"].includes(transaction.type)) sums.consumed = sums.consumed.plus(quantity.abs());
      if (transaction.type === "WASTAGE") sums.wastage = sums.wastage.plus(quantity.abs());
      if (transaction.type === "OUT") sums.stockOut = sums.stockOut.plus(quantity.abs());
    }
    for (const transaction of allProductTransactions) {
      netSinceOpening = netSinceOpening.plus(inventoryTransactionStockDelta(
        transaction.type,
        new Prisma.Decimal(transaction.quantity),
        transaction.previousQuantity,
        transaction.updatedQuantity,
      ));
    }
    const opening = new Prisma.Decimal(stock.quantity).minus(netSinceOpening);
    const closing = opening.plus(dailyNet);
    const unit = stock.variant.stockUnit ?? "PIECE";
    const stockName = stock.branch?.name ? `${stock.variant.product.name} (${stock.branch.name})` : stock.variant.product.name;
    return {
      stockId: stock.id,
      branchId: stock.branchId,
      branchName: stock.branch?.name ?? null,
      productId: stock.variant.productId,
      name: stockName,
      unit,
      opening: opening.toFixed(3),
      received: sums.received.toFixed(3),
      returned: sums.returned.toFixed(3),
      reversed: sums.reversed.toFixed(3),
      consumed: sums.consumed.toFixed(3),
      wastage: sums.wastage.toFixed(3),
      stockOut: sums.stockOut.toFixed(3),
      closing: closing.toFixed(3),
      lowStock: closing.lte(stock.reorderLevel),
    };
  });
  const consumed = transactions.filter((transaction) => ["SERVICE_CONSUMPTION", "DEFAULT_CONSUMPTION", "EXTRA_CONSUMPTION"].includes(transaction.type));
  const bookingIds = [...new Set(consumed.map(({ bookingId }) => bookingId).filter((id): id is string => Boolean(id)))];
  const bookingServiceIds = [...new Set(consumed.map(({ bookingServiceId }) => bookingServiceId).filter((id): id is string => Boolean(id)))];
  const totalCustomers = new Set(consumed.map(({ customerId }) => customerId).filter(Boolean)).size;
  const completedServiceRows = bookingServiceIds.length ? await prisma.bookingService.findMany({
    where: { id: { in: bookingServiceIds }, status: "COMPLETED" },
    select: { quantity: true },
  }) : [];
  const serviceTotals = new Map<string, { serviceName: string; productName: string; unit: string; quantity: Prisma.Decimal }>();
  const staffTotals = new Map<string, { staffName: string; productName: string; unit: string; quantity: Prisma.Decimal }>();
  for (const transaction of consumed) {
    const quantity = new Prisma.Decimal(transaction.quantity).abs();
    const unit = transaction.stock.variant.stockUnit ?? transaction.unit ?? "PIECE";
    const productName = transaction.stock.variant.product.name;
    const serviceKey = `${transaction.serviceId ?? "unknown"}:${transaction.stockId}`;
    const serviceValue = serviceTotals.get(serviceKey) ?? { serviceName: transaction.service?.name ?? "Unknown service", productName, unit, quantity: new Prisma.Decimal(0) };
    serviceValue.quantity = serviceValue.quantity.plus(quantity);
    serviceTotals.set(serviceKey, serviceValue);
    if (transaction.staffId) {
      const staffKey = `${transaction.staffId}:${transaction.stockId}`;
      const staffValue = staffTotals.get(staffKey) ?? { staffName: staffNames.get(transaction.staffId) ?? "Staff", productName, unit, quantity: new Prisma.Decimal(0) };
      staffValue.quantity = staffValue.quantity.plus(quantity);
      staffTotals.set(staffKey, staffValue);
    }
  }
  const report = {
    salonId,
    salonName: selectedBranch?.name ?? salon.name,
    branchId: selectedBranch?.id ?? (salon.parentId ? salon.id : null),
    branchName: selectedBranch?.name ?? (salon.parentId ? salon.name : null),
    date: reportDate,
    period: options.period ?? "EVENING",
    timezone: timeZone,
    generatedAt: generatedAt.toISOString(),
    includeLowStockAlerts: options.includeLowStockAlerts ?? true,
    includeDailyServiceSummary: options.includeDailyServiceSummary ?? true,
    includeProductConsumption: options.includeProductConsumption ?? true,
    totalCustomers,
    totalServices: completedServiceRows.reduce((total, item) => total + item.quantity, 0) || bookingIds.length,
    products,
    services: [...serviceTotals.values()].map(({ serviceName, productName, unit, quantity }) => ({ serviceName, productName, unit, quantity: quantity.toFixed(3) })),
    staff: [...staffTotals.values()].map(({ staffName, productName, unit, quantity }) => ({ staffName, productName, unit, quantity: quantity.toFixed(3) })),
    productCountUsed: products.filter((product) => Number(product.consumed) > 0).length,
    lowStock: products.filter((product) => product.lowStock).map(({ name, closing, unit }) => ({ name, quantity: closing, unit })),
  };
  return { report };
}

async function assertWhatsAppSubscription(salonId: string) {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { ownerId: true, parent: { select: { ownerId: true } } },
  });
  if (!salon) return false;
  const ownerId = salon.parent?.ownerId ?? salon.ownerId;
  const feature = await prisma.subscriptionFeature.findUnique({ where: { key: "whatsapp" }, select: { id: true, isActive: true } });
  if (!feature?.isActive) return false;
  const subscription = await prisma.subscription.findFirst({
    where: {
      vendorId: ownerId,
      plan: { isActive: true },
      status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] },
      startsAt: { lte: new Date() },
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    orderBy: { createdAt: "desc" },
    select: { planId: true },
  });
  if (!subscription) return false;
  const enabled = await prisma.subscriptionPlanFeature.findUnique({
    where: { planId_featureId: { planId: subscription.planId, featureId: feature.id } },
    select: { enabled: true },
  });
  return enabled?.enabled ?? false;
}

export function getInventoryDailyReportDeliveryStatus(statuses: string[]): InventoryDailyReportStatus | null {
  if (!statuses.length) return null;
  if (statuses.includes("FAILED")) return InventoryDailyReportStatus.FAILED;
  if (!statuses.every((status) => ["SENT", "DELIVERED", "READ"].includes(status))) return InventoryDailyReportStatus.PROCESSING;
  if (statuses.every((status) => status === "READ")) return InventoryDailyReportStatus.READ;
  if (statuses.every((status) => ["DELIVERED", "READ"].includes(status))) return InventoryDailyReportStatus.DELIVERED;
  return InventoryDailyReportStatus.SENT;
}

export async function syncInventoryDailyReportDelivery(tx: Prisma.TransactionClient, reportId: string) {
  const messages = await tx.whatsAppMessage.findMany({
    where: { inventoryReportId: reportId },
    select: { status: true, providerMessageId: true, failureReason: true },
  });
  if (!messages.length) return;
  const report = await tx.inventoryDailyReport.findUnique({ where: { id: reportId }, select: { sentAt: true } });
  if (!report) return;
  const providerMessageIds = messages.map(({ providerMessageId }) => providerMessageId).filter((id): id is string => Boolean(id));
  const failed = messages.find(({ status }) => status === "FAILED");
  if (failed) {
    await tx.inventoryDailyReport.update({
      where: { id: reportId },
      data: {
        status: InventoryDailyReportStatus.FAILED,
        providerMessageId: providerMessageIds.join(",") || null,
        failureReason: failed.failureReason ?? "One or more report messages failed.",
      },
    });
    return;
  }
  const status = getInventoryDailyReportDeliveryStatus(messages.map(({ status: messageStatus }) => messageStatus));
  if (!status) return;
  await tx.inventoryDailyReport.update({
    where: { id: reportId },
    data: {
      status,
      providerMessageId: providerMessageIds.join(",") || null,
      ...(status !== InventoryDailyReportStatus.PROCESSING ? { sentAt: report.sentAt ?? new Date() } : {}),
      failureReason: null,
    },
  });
}

async function sendReport(reportId: string) {
  const report = await prisma.inventoryDailyReport.findUnique({
    where: { id: reportId },
    include: {
      salon: { select: { id: true, parentId: true } },
    },
  });
  if (!report || report.status !== InventoryDailyReportStatus.QUEUED) return;
  const claimed = await prisma.inventoryDailyReport.updateMany({
    where: { id: reportId, status: InventoryDailyReportStatus.QUEUED },
    data: { status: InventoryDailyReportStatus.PROCESSING, attempts: { increment: 1 }, failureReason: null },
  });
  if (!claimed.count) return;
  try {
    const settings = await prisma.inventoryDailyReportSetting.findUnique({
      where: { salonId_scopeKey: { salonId: report.salonId, scopeKey: report.scopeKey } },
    });
    if (!settings?.enabled || !settings.connectionId || !settings.templateId || !await assertWhatsAppSubscription(report.salonId)) {
      throw new Error("Automated WhatsApp reports are disabled or unavailable for this subscription.");
    }
    const connectionSalonIds = [...new Set([report.salonId, report.salon.parentId, report.branchId, settings.branchId].filter((id): id is string => Boolean(id)))];
    const connection = await prisma.whatsAppConnection.findFirst({
      where: { id: settings.connectionId, salonId: { in: connectionSalonIds }, status: "CONNECTED" },
      select: { id: true, vendorId: true },
    });
    const template = await prisma.whatsAppTemplate.findFirst({
      where: {
        id: settings.templateId,
        status: "APPROVED",
        providerStatus: "APPROVED",
        category: "UTILITY",
        OR: [...connectionSalonIds.map((salonId) => ({ salonId })), { salonId: null }],
      },
    });
    if (!connection || !template) throw new Error("WHATSAPP_REPORT_CONFIGURATION_UNAVAILABLE");
    const existing = await prisma.whatsAppMessage.findMany({
      where: { inventoryReportId: reportId },
      select: { id: true, status: true },
    });
    if (!existing.length) {
      const snapshot = report.report as unknown as Parameters<typeof formatReportMessages>[0];
      const messages = formatReportMessages(snapshot);
      const reportBranchId = report.branchId ?? (report.salon.parentId ? report.salon.id : null);
      await prisma.whatsAppMessage.createMany({
        data: messages.map((message) => ({
          vendorId: connection.vendorId,
          salonId: report.salonId,
          branchId: reportBranchId,
          inventoryReportId: report.id,
          connectionId: connection.id,
          templateId: template.id,
          direction: "OUTBOUND",
          messageType: "TEMPLATE",
          phoneNumber: settings.recipient,
          templatePayload: [{ type: "text", text: message }],
          messageCategory: "UTILITY",
        })),
      });
    }
    const queuedMessages = await prisma.whatsAppMessage.findMany({
      where: { inventoryReportId: reportId, status: "QUEUED" },
      select: { id: true },
    });
    for (const message of queuedMessages) {
      await enqueue("message", { type: "message", id: message.id });
    }
    if (!queuedMessages.length) {
      await prisma.$transaction((tx) => syncInventoryDailyReportDelivery(tx, reportId));
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : "WHATSAPP_REPORT_DELIVERY_FAILED";
    await prisma.inventoryDailyReport.update({
      where: { id: reportId },
      data: { status: InventoryDailyReportStatus.FAILED, failureReason: reason.slice(0, 1000) },
    });
    logger.error("inventory_daily_report_delivery_failed", { reportId, salonId: report.salonId, reason });
  }
}

export async function scheduleDailyInventoryReports(now = new Date()) {
  const staleCutoff = new Date(now.getTime() - 10 * 60 * 1000);
  await prisma.inventoryDailyReport.updateMany({
    where: { status: InventoryDailyReportStatus.PROCESSING, updatedAt: { lt: staleCutoff } },
    data: {
      status: InventoryDailyReportStatus.FAILED,
      failureReason: "Worker stopped during delivery; provider outcome is unknown. A manual retry may duplicate delivery.",
    },
  });
  const queued = await prisma.inventoryDailyReport.findMany({
    where: { status: InventoryDailyReportStatus.QUEUED, updatedAt: { lt: new Date(now.getTime() - 30 * 1000) } },
    select: { id: true },
    take: 50,
    orderBy: { updatedAt: "asc" },
  });
  for (const report of queued) await sendReport(report.id);
  const settings = await prisma.inventoryDailyReportSetting.findMany({
    where: { enabled: true },
    select: {
      salonId: true,
      branchId: true,
      scopeKey: true,
      timezone: true,
      morningEnabled: true,
      eveningEnabled: true,
      morningReportTime: true,
      eveningReportTime: true,
      recipient: true,
      includeLowStockAlerts: true,
      includeDailyServiceSummary: true,
    },
    take: 500,
  });
  const productConsumptionOptions = await prisma.$queryRaw<Array<{
    salonId: string;
    scopeKey: string;
    includeProductConsumption: boolean;
  }>>(Prisma.sql`
    SELECT "salonId", "scopeKey", "includeProductConsumption"
    FROM "InventoryDailyReportSetting"
    WHERE "enabled" = true
  `);
  const productConsumptionByScope = new Map(
    productConsumptionOptions.map((setting) => [
      `${setting.salonId}:${setting.scopeKey}`,
      setting.includeProductConsumption,
    ]),
  );
  for (const setting of settings) {
    try {
      const schedules: Array<{ period: ReportPeriod; enabled: boolean; time: string }> = [
        { period: "MORNING", enabled: setting.morningEnabled, time: setting.morningReportTime },
        { period: "EVENING", enabled: setting.eveningEnabled, time: setting.eveningReportTime },
      ];
      for (const schedule of schedules) {
        if (!schedule.enabled) continue;
        const local = getInventoryReportScheduleState(now, setting.timezone, schedule.time);
        if (!local.due) continue;
        const reportDate = getInventoryReportDate(schedule.period, local.reportDate);
        const { report } = await buildDailyReport(setting.salonId, reportDate, setting.timezone, {
          branchId: setting.branchId,
          includeLowStockAlerts: setting.includeLowStockAlerts,
          includeDailyServiceSummary: setting.includeDailyServiceSummary,
          includeProductConsumption: productConsumptionByScope.get(`${setting.salonId}:${setting.scopeKey}`) ?? true,
          period: schedule.period,
        });
        const dateValue = new Date(`${reportDate}T00:00:00.000Z`);
        const created = await prisma.inventoryDailyReport.createMany({
          data: [{
            salonId: setting.salonId,
            branchId: setting.branchId,
            scopeKey: setting.scopeKey,
            reportDate: dateValue,
            period: schedule.period,
            status: InventoryDailyReportStatus.QUEUED,
            report: report as unknown as Prisma.InputJsonValue,
            recipient: setting.recipient,
          }],
          skipDuplicates: true,
        });
        if (created.count) {
          const run = await prisma.inventoryDailyReport.findUnique({
            where: {
              salonId_scopeKey_reportDate_period: {
                salonId: setting.salonId,
                scopeKey: setting.scopeKey,
                reportDate: dateValue,
                period: schedule.period,
              },
            },
            select: { id: true },
          });
          if (run) await sendReport(run.id);
        }
      }
    } catch (error) {
      logger.error("inventory_daily_report_schedule_failed", {
        salonId: setting.salonId,
        code: error instanceof Error ? error.message : "INVENTORY_REPORT_ERROR",
      });
    }
  }
}

export async function getDailyReportSettings(salonId: string, actor: ReportActor, branchId?: string) {
  const salon = await assertReportAccess(salonId, actor);
  if (branchId) {
    const rootSalonId = salon.parentId ?? salon.id;
    const branch = await prisma.salon.findFirst({ where: { id: branchId, parentId: rootSalonId }, select: { id: true } });
    if (!branch) throw { status: 400, code: "INVALID_REPORT_BRANCH", message: "Selected branch does not belong to this salon." };
    await assertReportAccess(branchId, actor);
  }
  const scopeKey = branchId ?? "ROOT";
  const setting = await prisma.inventoryDailyReportSetting.findUnique({
    where: { salonId_scopeKey: { salonId, scopeKey } },
    select: {
      id: true,
      salonId: true,
      branchId: true,
      connectionId: true,
      templateId: true,
      recipient: true,
      timezone: true,
      reportTime: true,
      morningEnabled: true,
      eveningEnabled: true,
      morningReportTime: true,
      eveningReportTime: true,
      includeLowStockAlerts: true,
      includeDailyServiceSummary: true,
      enabled: true,
      updatedAt: true,
    },
  });
  if (!setting) return null;
  const includeProductConsumption = await getProductConsumptionOption(salonId, scopeKey);
  return { ...setting, includeProductConsumption };
}

export async function saveDailyReportSettings(input: {
  salonId: string;
  branchId?: string | null;
  connectionId: string;
  templateId: string;
  recipient: string;
  timezone: string;
  reportTime?: string;
  morningEnabled: boolean;
  eveningEnabled: boolean;
  morningReportTime: string;
  eveningReportTime: string;
  includeProductConsumption: boolean;
  includeLowStockAlerts: boolean;
  includeDailyServiceSummary: boolean;
  enabled: boolean;
}, actor: ReportActor) {
  const salon = await assertReportAccess(input.salonId, actor);
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: input.timezone });
  } catch {
    throw { status: 400, code: "INVALID_TIMEZONE", message: "Provide a valid IANA timezone." };
  }
  if (!/^\+[1-9]\d{7,14}$/.test(input.recipient)) {
    throw { status: 400, code: "INVALID_REPORT_RECIPIENT", message: "Use an international phone number such as +919876543210." };
  }
  const parentSalonId = salon.parentId ?? salon.id;
  const selectedBranch = input.branchId
    ? await prisma.salon.findFirst({ where: { id: input.branchId, parentId: parentSalonId }, select: { id: true } })
    : null;
  if (input.branchId && !selectedBranch) {
    throw { status: 400, code: "INVALID_REPORT_BRANCH", message: "Selected branch does not belong to this salon." };
  }
  const salonScope = [...new Set([salon.id, salon.parentId, selectedBranch?.id].filter((id): id is string => Boolean(id)))];
  const scopeKey = selectedBranch?.id ?? "ROOT";
  const connection = await prisma.whatsAppConnection.findFirst({
    where: {
      id: input.connectionId,
      salonId: { in: salonScope },
      ...(input.enabled ? { status: "CONNECTED" } : {}),
    },
    select: { id: true },
  });
  const template = await prisma.whatsAppTemplate.findFirst({
    where: {
      id: input.templateId,
      OR: [...salonScope.map((salonId) => ({ salonId })), { salonId: null }],
      ...(input.enabled ? { status: "APPROVED", providerStatus: "APPROVED", category: "UTILITY" as const } : {}),
    },
    select: { id: true, body: true },
  });
  if (!connection || !template) {
    throw { status: 400, code: "WHATSAPP_REPORT_CONFIGURATION_INVALID", message: "Choose a connected WhatsApp number and an approved utility template." };
  }
  if (input.enabled && !template.body.includes("{{1}}")) {
    throw { status: 400, code: "WHATSAPP_REPORT_TEMPLATE_INVALID", message: "The approved utility template must include a {{1}} body placeholder for the report text." };
  }
  if (input.enabled && (input.morningEnabled || input.eveningEnabled) && !await assertWhatsAppSubscription(input.salonId)) {
    throw { status: 403, code: "WHATSAPP_SUBSCRIPTION_REQUIRED", message: "An active subscription with WhatsApp access is required to enable reports." };
  }
  const { reportTime: _legacyReportTime, includeProductConsumption, ...settingsData } = input;
  const saved = await prisma.$transaction(async (tx) => {
    const setting = await tx.inventoryDailyReportSetting.upsert({
      where: { salonId_scopeKey: { salonId: input.salonId, scopeKey } },
      create: {
        ...settingsData,
        scopeKey,
        reportTime: input.eveningReportTime,
        updatedById: actor.userId,
      },
      update: {
        ...settingsData,
        scopeKey,
        reportTime: input.eveningReportTime,
        updatedById: actor.userId,
      },
      select: {
        id: true,
        salonId: true,
        branchId: true,
        connectionId: true,
        templateId: true,
        recipient: true,
        timezone: true,
        reportTime: true,
        morningEnabled: true,
        eveningEnabled: true,
        morningReportTime: true,
        eveningReportTime: true,
        includeLowStockAlerts: true,
        includeDailyServiceSummary: true,
        enabled: true,
        updatedAt: true,
      },
    });
    await tx.$executeRaw(Prisma.sql`
      UPDATE "InventoryDailyReportSetting"
      SET "includeProductConsumption" = ${includeProductConsumption}
      WHERE "id" = ${setting.id}
    `);
    return setting;
  });
  return { ...saved, includeProductConsumption };
}

export async function previewDailyInventoryReport(
  salonId: string,
  actor: ReportActor,
  reportDate?: string,
  branchId?: string,
  period: ReportPeriod = "EVENING",
) {
  const salon = await assertReportAccess(salonId, actor);
  if (branchId) await getDailyReportSettings(salonId, actor, branchId);
  const settings = await prisma.inventoryDailyReportSetting.findUnique({
    where: { salonId_scopeKey: { salonId, scopeKey: branchId ?? "ROOT" } },
  });
  const includeProductConsumption = await getProductConsumptionOption(salonId, branchId ?? "ROOT");
  const timezone = settings?.timezone ?? "Asia/Kolkata";
  const localDate = reportDate ?? getInventoryReportScheduleState(new Date(), timezone).reportDate;
  const date = reportDate ?? getInventoryReportDate(period, localDate);
  const { report } = await buildDailyReport(salonId, date, timezone, {
    branchId: branchId ?? settings?.branchId,
    includeLowStockAlerts: settings?.includeLowStockAlerts,
    includeDailyServiceSummary: settings?.includeDailyServiceSummary,
    includeProductConsumption,
    period,
  });
  return { report, period, messages: formatReportMessages(report) };
}

export async function sendDailyInventoryReportTest(salonId: string, actor: ReportActor, branchId?: string) {
  const salon = await assertReportAccess(salonId, actor);
  if (branchId) await getDailyReportSettings(salonId, actor, branchId);
  const settings = await prisma.inventoryDailyReportSetting.findUnique({
    where: { salonId_scopeKey: { salonId, scopeKey: branchId ?? "ROOT" } },
  });
  if (!settings?.connectionId || !settings.templateId || !settings.recipient) {
    throw { status: 400, code: "WHATSAPP_REPORT_CONFIGURATION_REQUIRED", message: "Save a WhatsApp connection, approved template, and recipient before sending a test report." };
  }
  if (!await assertWhatsAppSubscription(salonId)) {
    throw { status: 403, code: "WHATSAPP_SUBSCRIPTION_REQUIRED", message: "An active subscription with WhatsApp access is required to send reports." };
  }
  const salonScope = [...new Set([salon.id, salon.parentId, settings.branchId].filter((id): id is string => Boolean(id)))];
  const connection = await prisma.whatsAppConnection.findFirst({
    where: { id: settings.connectionId, salonId: { in: salonScope }, status: "CONNECTED" },
    select: { id: true, vendorId: true },
  });
  const template = await prisma.whatsAppTemplate.findFirst({
    where: {
      id: settings.templateId,
      status: "APPROVED",
      providerStatus: "APPROVED",
      category: "UTILITY",
      OR: [...salonScope.map((scopeSalonId) => ({ salonId: scopeSalonId })), { salonId: null }],
    },
    select: { id: true },
  });
  if (!connection || !template) {
    throw { status: 400, code: "WHATSAPP_REPORT_CONFIGURATION_INVALID", message: "Choose a connected WhatsApp number and an approved utility template." };
  }
  const reportDate = getInventoryReportScheduleState(new Date(), settings.timezone).reportDate;
  const includeProductConsumption = await getProductConsumptionOption(salonId, branchId ?? "ROOT");
  const { report } = await buildDailyReport(salonId, reportDate, settings.timezone, {
    branchId: settings.branchId,
    includeLowStockAlerts: settings.includeLowStockAlerts,
    includeDailyServiceSummary: settings.includeDailyServiceSummary,
    includeProductConsumption,
  });
  const messages = formatReportMessages(report);
  const reportBranchId = report.branchId ?? (salon.parentId ? salon.id : null);
  const queued = [];
  for (const message of messages) {
    const queuedMessage = await prisma.whatsAppMessage.create({
      data: {
        vendorId: connection.vendorId,
        salonId,
        branchId: reportBranchId,
        connectionId: connection.id,
        templateId: template.id,
        direction: "OUTBOUND",
        messageType: "TEMPLATE",
        phoneNumber: settings.recipient,
        templatePayload: [{ type: "text", text: message }],
        messageCategory: "UTILITY",
      },
      select: { id: true },
    });
    queued.push(queuedMessage.id);
  }
  for (const id of queued) await enqueue("message", { type: "message", id });
  return { queued: queued.length, recipient: settings.recipient };
}

export async function listDailyReports(salonId: string, actor: ReportActor, limit: number, branchId?: string, period?: ReportPeriod) {
  await assertReportAccess(salonId, actor);
  if (branchId) await assertReportAccess(branchId, actor);
  return prisma.inventoryDailyReport.findMany({
    where: { salonId, ...(branchId !== undefined ? { branchId } : {}), ...(period ? { period } : {}) },
    orderBy: { reportDate: "desc" },
    take: limit,
  });
}

export async function retryDailyReport(reportId: string, actor: ReportActor) {
  const report = await prisma.inventoryDailyReport.findUnique({ where: { id: reportId }, select: { id: true, salonId: true, branchId: true, status: true } });
  if (!report) throw { status: 404, code: "INVENTORY_REPORT_NOT_FOUND", message: "Daily inventory report not found." };
  await assertReportAccess(report.salonId, actor);
  if (report.branchId) await assertReportAccess(report.branchId, actor);
  if (report.status !== InventoryDailyReportStatus.FAILED) {
    throw { status: 409, code: "INVENTORY_REPORT_NOT_RETRYABLE", message: "Only failed reports can be retried." };
  }
  await prisma.$transaction(async (tx) => {
    await tx.whatsAppMessage.updateMany({
      where: { inventoryReportId: reportId, status: "FAILED" },
      data: { status: "QUEUED", failureCode: null, failureReason: null, failedAt: null, submittedAt: null, providerMessageId: null },
    });
    await tx.inventoryDailyReport.update({ where: { id: reportId }, data: { status: InventoryDailyReportStatus.QUEUED, failureReason: null } });
  });
  await sendReport(reportId);
  return prisma.inventoryDailyReport.findUnique({ where: { id: reportId } });
}
