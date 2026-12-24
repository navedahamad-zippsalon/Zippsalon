import apiClient from "../../../../api/client";
import { normalizeProfile } from "../utils/profileHelpers";

function read(response, allowNull = false) {
  if (response.data?.success !== true || response.data.data === undefined || (!allowNull && response.data.data === null)) throw new Error("The server could not confirm this response.");
  return response.data.data;
}
export async function getProfile(signal) {
  return normalizeProfile(read(await apiClient.get("/staff/me/profile", { signal })));
}
export async function updateProfile(payload, signal) {
  const user = read(await apiClient.patch("/users/profile", payload, { signal }));
  if (!user.id) throw new Error("The server did not confirm the saved profile.");
  return user;
}
export async function getReviews(signal) {
  const data = read(await apiClient.get("/staff/me/reviews", { signal }));
  if (!data.summary || !Array.isArray(data.reviews)) throw new Error("The server returned incomplete reviews.");
  return data;
}
export async function getAttendance(signal) {
  const data = read(await apiClient.get("/staff/me/attendance", { signal }));
  if (!Array.isArray(data)) throw new Error("The server returned incomplete attendance records.");
  return data;
}
function readBank(response, allowNull = false) {
  const bank = read(response, allowNull);
  if (bank && (!bank.id || bank.hasBankDetails !== true)) throw new Error("The server returned incomplete bank details.");
  return bank;
}
export async function getBank(signal) { return readBank(await apiClient.get("/staff/me/bank-details", { signal }), true); }
export async function saveBank(payload, signal) { return readBank(await apiClient.put("/staff/me/bank-details", payload, { signal })); }
export async function deleteBank(signal) {
  const response = await apiClient.delete("/staff/me/bank-details", { signal });
  if (response.data?.success !== true) throw new Error("The server did not confirm deletion.");
  return null;
}
export async function generateQr(signal) {
  const data = read(await apiClient.post("/staff/me/bank-details/qr", {}, { signal }));
  if (typeof data.qrCode !== "string" || !data.qrCode.startsWith("data:image/png;base64,")) throw new Error("The server did not return a valid QR image.");
  return data;
}
