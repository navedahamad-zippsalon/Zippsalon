import apiClient from "../../../../api/client";
import { normalizeEarnings, normalizeCommissions } from "../utils/earningsHelpers";

function readResponse(response) {
  if (response.data?.success !== true || !response.data.data) throw new Error("The server could not confirm the earnings response.");
  return response.data.data;
}

export async function getStaffEarnings(signal) {
  const response = await apiClient.get("/staff/me/earnings", { signal });
  return normalizeEarnings(readResponse(response));
}

export async function getStaffCommissions(signal) {
  const response = await apiClient.get("/staff/me/commissions", { signal });
  return normalizeCommissions(readResponse(response));
}
