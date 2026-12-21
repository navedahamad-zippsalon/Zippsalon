import axios from "axios";
import { Platform } from "react-native";
import Constants from "expo-constants";
import { tokenStore } from "./tokenStore";

// Dynamically resolve the right API URL based on platform:
const getBaseUrl = () => {
  // Release builds must use the configured server and it must be HTTPS.
  if (!__DEV__) {
    const url = process.env.EXPO_PUBLIC_API_URL;
    // Test builds against a local backend can opt in to plain http.
    const allowHttp = process.env.EXPO_PUBLIC_ALLOW_HTTP === "true";
    if (!url || !(url.startsWith("https://") || (allowHttp && url.startsWith("http://")))) {
      throw new Error("EXPO_PUBLIC_API_URL must be an https:// URL in release builds");
    }
    return url;
  }

  // 1. Web browser: always use localhost
  if (Platform.OS === "web") {
    return "http://localhost:4000/api/v1";
  }

  // 2. Expo Go auto-detects host machine IP on any Wi-Fi network:
  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.manifest?.debuggerHost ||
    Constants.manifest2?.extra?.expoGo?.debuggerHost;
  const hostIp = hostUri ? hostUri.split(":")[0] : null;
  if (hostIp) {
    return `http://${hostIp}:4000/api/v1`;
  }

  // 3. Explicitly set in .env
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  // 4. Fallback for physical devices / emulators on Wi-Fi
  return "http://192.168.1.16:4000/api/v1";
};

const BASE = getBaseUrl();
console.log("[ZippSalon API] Connected to:", BASE);
export const api = axios.create({ baseURL: BASE, timeout: 15000 });

// 1) Attach token and log request for easy debugging
api.interceptors.request.use(async (config) => {
  const token = await tokenStore.getAccess();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (__DEV__) {
    console.log(`[API Request] ${config.method?.toUpperCase()} -> ${config.baseURL || ""}${config.url}`);
  }
  return config;
});

// 2) Handle session expiry (401 Unauthorized)
let onLogout = null;
export const setLogoutHandler = (fn) => {
  onLogout = fn;
};

api.interceptors.response.use(
  (res) => {
    if (__DEV__) {
      console.log(`[API Response] ${res.status} <- ${res.config?.url}`);
    }
    return res;
  },
  async (error) => {
    if (__DEV__) {
      console.warn(
        `[API Error] ${error.message} <- ${error.config?.baseURL || ""}${error.config?.url || ""}`
      );
    }
    // If token is invalid or expired, clear storage and notify app
    if (error.response?.status === 401) {
      const currentToken = await tokenStore.getAccess();
      // Don't auto-logout if we're in mock/dev bypass mode
      if (currentToken && (currentToken.startsWith("mock-") || currentToken.includes("bypass"))) {
        return Promise.reject(error);
      }
      await tokenStore.clear();
      onLogout?.();
    }
    return Promise.reject(error);
  }
);

// Turns any API error into a friendly message for UI
export function errorMessage(e) {
  if (!e?.response) {
    return e?.message || "Unable to connect. Please check your internet connection.";
  }
  const data = e.response.data;
  return (
    data?.message ||
    data?.error ||
    (data?.code ? `Error: ${data.code}` : null) ||
    `Request failed with status ${e.response.status}`
  );
}
