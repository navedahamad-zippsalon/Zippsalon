export const earningsPeriods = [
  { key: "today", label: "Today", description: "Today" },
  { key: "thisWeek", label: "Recent week", description: "Today and the previous seven days" },
  { key: "thisMonth", label: "This month", description: "This month to date" },
];

// Preserve missing values: an absent amount must never become a zero balance.
export function earningsNumber(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function normalizeEarnings(data) {
  if (!data || typeof data.periods !== "object" || !data.periods || !Array.isArray(data.recentEarnings)) {
    throw new Error("The server returned incomplete earnings information.");
  }
  const periods = {};
  for (const { key } of earningsPeriods) {
    const source = data.periods[key];
    if (source) periods[key] = {
      commission: earningsNumber(source.commission),
      revenue: earningsNumber(source.grossAmount),
      records: earningsNumber(source.services),
    };
  }
  return {
    periods,
    rate: data.commissionRate || null,
    transactions: data.recentEarnings.filter((item) => item?.id).map((item) => ({
      id: item.id, date: item.date, customer: item.customerName, service: item.serviceName,
      amount: earningsNumber(item.grossAmount), commission: earningsNumber(item.commissionAmount),
      rate: item.commissionRate, approvalStatus: item.approvalStatus, payoutStatus: item.payoutStatus,
      paymentMethod: item.paymentMethod,
    })),
  };
}

export function normalizeCommissions(data) {
  if (!data?.summary || typeof data.summary !== "object") throw new Error("The server returned incomplete payout information.");
  return {
    month: data.summary.currentMonth,
    paid: earningsNumber(data.summary.paidCommission),
    pending: earningsNumber(data.summary.pendingCommission),
  };
}

export function earningsDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export function statusLabel(value) {
  return typeof value === "string" ? value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()) : null;
}

export function payoutTone(status) {
  if (status === "PAID") return "green";
  if (status === "PENDING" || status === "PROCESSING") return "amber";
  return "muted";
}
