import apiClient from "../../../api/client";

// Turns a value into a number, or null if it is missing.
// We keep "missing" (null) and "zero" (0) different on purpose:
// 0 means "really zero", null means "we don't know", and the screen shows "—".
function readNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// Makes sure we always work with a list, even if the backend sent nothing.
function readList(value) {
  return Array.isArray(value) ? value : [];
}

// The backend sends a very big object with many fields.
// This function picks only what our two screens need and gives it simple names.
function cleanDashboard(data) {
  const kpis = data.kpis ?? {};
  const summary = data.summary ?? {};
  const bookingCounts = data.bookingAnalytics ?? {};
  const payments = data.revenueAnalytics ?? {};
  const todaySummary = data.dashboardSummary?.today ?? {};
  // Note: the backend calls this "month", but it is really the period we asked for
  // (today, this week or this month), compared with the same dates last month.
  const periodSummary = data.dashboardSummary?.month ?? {};

  return {
    ownerName: data.dashboardSummary?.greeting?.displayName ?? "",

    // Numbers about today (always today, whatever period we asked for).
    today: {
      collected: readNumber(kpis.todayRevenue),
      cash: readNumber(todaySummary.cashCollected),
      upi: readNumber(todaySummary.upiCollected),
      bookings: readNumber(kpis.todayAppointments),
      completed: readNumber(kpis.completedAppointments),
      pending: readNumber(kpis.pendingAppointments),
    },
    thisMonthCollected: readNumber(kpis.monthlyRevenue),

    staff: {
      total: readNumber(summary.staff),
      presentToday: readNumber(data.attendance?.present),
    },

    // Numbers about the period we asked for.
    period: {
      collected: readNumber(summary.revenue),
      stillToCollect: readNumber(payments.pending),
      refunded: readNumber(payments.refunded),
      totalBookings: readNumber(bookingCounts.total),
      completed: readNumber(bookingCounts.completed),
      cancelled: readNumber(bookingCounts.cancelled),
      customers: readNumber(summary.customers),
      sales: readNumber(periodSummary.salesAmount),
      changePercent: readNumber(periodSummary.salesChangePercentage),
      expenses: readNumber(periodSummary.expenseAmount),
      approximateProfit: readNumber(periodSummary.approximateProfit),
    },

    // Money collected per day: [{ date: "2026-12-15", amount: 1200 }, ...]
    revenueByDay: readList(data.revenueOverview).map((item) => ({
      date: item.date,
      amount: readNumber(item.revenue) ?? 0,
    })),

    topServices: readList(data.serviceRevenue).map((service) => ({
      id: service.serviceId ?? service.serviceName,
      name: service.serviceName,
      bookings: readNumber(service.bookingCount),
      revenue: readNumber(service.revenue),
      percent: readNumber(service.percentage) ?? 0,
    })),

    topStaff: readList(data.topPerformers).map((member) => ({
      id: member.staffId,
      name: member.staffName ?? "Staff member",
      bookings: readNumber(member.bookingCount),
      bookedValue: readNumber(member.revenue),
      rating: readNumber(member.rating),
    })),

    // Today's bookings that are not finished yet (the backend sends up to 10).
    upcomingToday: readList(data.todaySchedule).map((booking) => ({
      id: booking.bookingId,
      time: booking.time,
      customerName: booking.customerName,
      serviceName: booking.serviceName,
      staffName: booking.staffName,
      amount: readNumber(booking.amount),
      status: booking.status,
    })),
  };
}

// Asks the backend for the owner's dashboard numbers.
// period can be "today", "week" or "month".
export async function getOwnerDashboard(period) {
  // This calls: GET /api/v1/dashboard?period=week
  const response = await apiClient.get("/dashboard", {
    params: { period: period },
  });

  const body = response.data;

  // The backend always answers { success: true, data: {...} } when things go well.
  if (body?.success !== true || !body.data) {
    throw new Error("The server sent an unexpected dashboard response.");
  }

  return cleanDashboard(body.data);
}
