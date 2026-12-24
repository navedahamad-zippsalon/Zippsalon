import apiClient from "../../../../api/client";

function readResponse(response) {
  if (response.data?.success !== true || !response.data.data) throw new Error("The server could not confirm the schedule response.");
  return response.data.data;
}

export async function getSchedule(date, branchId, signal) {
  return readResponse(await apiClient.get("/staff/schedule", { params: { date, branchId }, signal }));
}

export async function updateScheduleSlot(slotId, isEnabled) {
  return readResponse(await apiClient.patch(`/staff/availability/slots/${encodeURIComponent(slotId)}`, { isEnabled }));
}

export async function startScheduleService(bookingId) {
  return readResponse(await apiClient.post(`/staff/bookings/${bookingId}/start-service`, {}));
}

export async function completeScheduleService(bookingId, notes) {
  return readResponse(await apiClient.post(`/staff/bookings/${bookingId}/complete-service`, { notes }));
}
