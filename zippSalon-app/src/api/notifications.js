import { api } from "./client";

const ICON_BY_TYPE = {
  booking: "booking",
  offer: "offer",
  offers: "offer",
  promo: "offer",
  wallet: "wallet",
  referral: "referral",
  salon: "salon",
};

function formatRelativeTime(value) {
  if (!value) return "";
  if (typeof value === "string" && /ago$|now$/i.test(value.trim())) {
    return value;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function normalizeNotification(item) {
  const type = String(item?.type || item?.category || item?.data?.type || "general").toLowerCase();
  const isRead = Boolean(item?.isRead ?? item?.read ?? item?.unread === false);

  return {
    id: String(item?.id ?? item?._id ?? Math.random()),
    type,
    icon: ICON_BY_TYPE[type] || "notification",
    title: item?.title || "",
    text: item?.text || item?.message || item?.body || item?.title || "",
    time: formatRelativeTime(item?.createdAt || item?.time),
    unread: item?.unread !== undefined ? Boolean(item.unread) : !isRead,
    data: item?.data || null,
  };
}

function isRouteUnavailable(err) {
  const status = err?.response?.status;
  return status === 404 || status === 501;
}

export const notificationsApi = {
  list: async () => {
    try {
      const res = await api.get("/customer/me/notifications");
      const raw = res.data?.data?.notifications || res.data?.data || [];
      return Array.isArray(raw) ? raw.map(normalizeNotification) : [];
    } catch (err) {
      if (isRouteUnavailable(err)) return [];
      throw err;
    }
  },

  markRead: async (id) => {
    try {
      const res = await api.patch(`/customer/me/notifications/${id}/read`);
      return res.data?.data ?? true;
    } catch (err) {
      if (isRouteUnavailable(err)) return true;
      throw err;
    }
  },

  markAllRead: async () => {
    try {
      const res = await api.patch("/customer/me/notifications/read-all");
      return res.data?.data ?? true;
    } catch (err) {
      if (isRouteUnavailable(err)) return true;
      throw err;
    }
  },

  registerPushToken: async ({ token, platform }) => {
    try {
      const res = await api.post("/customer/me/push-token", { token, platform });
      return res.data?.data ?? true;
    } catch (err) {
      if (isRouteUnavailable(err)) return null;
      throw err;
    }
  },

  updatePreferences: async (prefs) => {
    const res = await api.put("/customer/me", prefs);
    return res.data?.data;
  },
};
