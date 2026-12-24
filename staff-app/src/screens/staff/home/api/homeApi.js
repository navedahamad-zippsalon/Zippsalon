import apiClient from "../../../../api/client";

async function getHomeResource(path, signal, params) {
  const response = await apiClient.get(path, { signal, params });
  if (response.data?.success !== true || response.data.data === undefined) {
    throw new Error("The server returned an unexpected response.");
  }
  return response.data.data;
}

export function getHomeProfile(signal) {
  return getHomeResource("/staff/me/profile", signal);
}

export function getHomeDashboard(signal, branchId) {
  return getHomeResource("/staff/dashboard", signal, { branchId });
}

export function getHomeAppointments(date, signal, branchId) {
  return getHomeResource("/staff/schedule", signal, { date, branchId });
}

export function getHomeEarnings(signal) {
  return getHomeResource("/staff/me/earnings", signal);
}

export function getHomeNotifications(signal) {
  return getHomeResource("/staff/me/notifications", signal);
}

export async function markAllHomeNotificationsRead() {
  const response = await apiClient.patch("/staff/me/notifications/read-all");
  if (response.data?.success !== true || !Array.isArray(response.data.data)) {
    throw new Error("The server could not confirm the notification update.");
  }
  return response.data.data;
}

export async function updateHomeBookingStatus(bookingId, status) {
  const action = status === "CHECKED_IN" ? "start-service" : "complete-service";
  const response = await apiClient.post(`/staff/bookings/${bookingId}/${action}`, {});
  if (response.data?.success !== true) {
    throw new Error("The server could not confirm the booking update.");
  }
  return response.data.data;
}

async function saveHomeState(path, details, method = "post", branchId) {
  const response = await apiClient[method](path, details, { params: { branchId } });
  if (response.data?.success !== true) throw new Error("The server could not confirm this update.");
  return response.data.data;
}

export function checkInHomeStaff(branchId) {
  return saveHomeState("/staff/attendance/check-in", { branchId });
}

export function checkOutHomeStaff(branchId) {
  return saveHomeState("/staff/attendance/check-out", { branchId });
}

export function updateHomeAvailability(status, branchId) {
  return saveHomeState("/staff/availability", { status }, "put", branchId);
}
