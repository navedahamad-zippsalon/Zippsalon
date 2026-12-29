import prisma from "../lib/prisma.js";
import { getMonthKey, toPlainNumber } from "../lib/date-helpers.js";
import { founderKpi, founderRange, monthlyWindow, percentage, requireCount, roundMoney } from "../lib/founder-analytics.js";

// Only delivered orders represent completed sales; exclude pending/cancelled orders.
function deliveredOrders(range) {
  const {
    start,
    end
  } = founderRange(range);
  return {
    status: "DELIVERED",
    createdAt: {
      gte: start,
      lte: end
    }
  };
}

export async function getMarketplaceKpis(range = "30d") {
  const [orders, vendorCount, settlements] = await Promise.all([prisma.marketplaceOrder.aggregate({
    where: deliveredOrders(range),
    _count: {
      id: true
    },
    _sum: {
      gmv: true,
      commission: true
    }
  }), prisma.vendor.count({
    where: {
      status: "ACTIVE"
    }
  }), prisma.settlement.aggregate({
    where: {
      status: "pending"
    },
    _sum: {
      amount: true
    }
  })]);
  return [founderKpi({
    key: "orders_mtd",
    label: "Delivered Orders",
    value: orders._count.id
  }), founderKpi({
    key: "commission_earned",
    label: "Commission Earned",
    value: roundMoney(toPlainNumber(orders._sum.commission)),
    unit: "INR"
  }),
  // The schema has no order item quantities, so sold product units are unknown.
  founderKpi({
    key: "products_sold",
    label: "Products Sold (not recorded)",
    value: null
  }), founderKpi({
    key: "vendors_active",
    label: "Active Vendors",
    value: vendorCount
  }), founderKpi({
    key: "settlement_pending",
    label: "Settlement Pending",
    value: roundMoney(toPlainNumber(settlements._sum.amount)),
    unit: "INR",
    higherIsBetter: false
  }), founderKpi({
    key: "gmv_mtd",
    label: "Marketplace GMV",
    value: roundMoney(toPlainNumber(orders._sum.gmv)),
    unit: "INR"
  })];
}

export async function getMarketplaceGmvTrend(monthsCount = 6) {
  const {
    months,
    start,
    end
  } = monthlyWindow(monthsCount);
  const orders = await prisma.marketplaceOrder.findMany({
    where: {
      status: "DELIVERED",
      createdAt: {
        gte: start,
        lte: end
      }
    },
    select: {
      createdAt: true,
      gmv: true
    }
  });
  const totals = new Map(months.map(month => [month, 0]));
  for (const order of orders) {
    const month = getMonthKey(order.createdAt);
    // Monthly GMV = sum of delivered-order values in that IST month.
    if (totals.has(month)) {
      totals.set(month, totals.get(month) + toPlainNumber(order.gmv));
    }
  }
  return {
    labels: months,
    series: [{
      key: "gmv",
      label: "Marketplace GMV",
      data: months.map(month => roundMoney(totals.get(month)))
    }]
  };
}

export async function getMarketplaceCategories(range = "30d", limit = 5) {
  requireCount(limit, "limit", 100);
  const groups = await prisma.marketplaceOrder.groupBy({
    where: deliveredOrders(range),
    by: ["category"],
    _sum: {
      gmv: true
    }
  });
  const totalGmv = groups.reduce((sum, group) => sum + toPlainNumber(group._sum.gmv), 0);
  const rows = groups.map(group => {
    const amount = toPlainNumber(group._sum.gmv);
    return {
      key: group.category,
      label: group.category,
      amount: roundMoney(amount),
      // Share uses all categories, even when displaying only the top five.
      pct: percentage(amount, totalGmv)
    };
  });
  return rows.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label)).slice(0, limit);
}

export async function getMarketplaceVendors(range = "30d", limit = 10) {
  requireCount(limit, "limit", 100);
  const groups = await prisma.marketplaceOrder.groupBy({
    where: deliveredOrders(range),
    by: ["vendorId"],
    _count: {
      id: true
    },
    _sum: {
      commission: true
    }
  });
  // Rank all matching vendors before taking the top rows; do not cap each vendor at 50 orders.
  groups.sort((a, b) => toPlainNumber(b._sum.commission) - toPlainNumber(a._sum.commission) || a.vendorId.localeCompare(b.vendorId));
  const topGroups = groups.slice(0, limit);
  const vendors = await prisma.vendor.findMany({
    where: {
      id: {
        in: topGroups.map(group => group.vendorId)
      }
    },
    include: {
      settlements: {
        orderBy: {
          createdAt: "desc"
        },
        take: 1
      }
    }
  });
  const vendorById = new Map(vendors.map(vendor => [vendor.id, vendor]));
  return topGroups.map(group => {
    const vendor = vendorById.get(group.vendorId);
    return {
      vendorId: group.vendorId,
      name: vendor?.name ?? "Unknown vendor",
      category: vendor?.category ?? null,
      orders: group._count.id,
      commissionEarned: roundMoney(toPlainNumber(group._sum.commission)),
      // Missing settlement data does not prove that the vendor has been paid.
      settlement: vendor?.settlements[0]?.status ?? "not_recorded"
    };
  });
}
