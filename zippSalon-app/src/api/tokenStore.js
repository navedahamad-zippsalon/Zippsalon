import * as SecureStore from "expo-secure-store";

const ACCESS = "zs_access";
const REFRESH = "zs_refresh";
const USER = "zs_user";

export const tokenStore = {
  // Read token
  getAccess: () => SecureStore.getItemAsync(ACCESS),
  getRefresh: () => SecureStore.getItemAsync(REFRESH),

  // Read saved user profile
  getUser: async () => {
    try {
      const raw = await SecureStore.getItemAsync(USER);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  // Save tokens and optional user profile
  async set(access, refresh, user) {
    if (access) await SecureStore.setItemAsync(ACCESS, access);
    if (refresh) await SecureStore.setItemAsync(REFRESH, refresh);
    if (user) await SecureStore.setItemAsync(USER, JSON.stringify(user));
  },

  // Save or update user profile
  async setUser(user) {
    if (user) {
      await SecureStore.setItemAsync(USER, JSON.stringify(user));
    } else {
      await SecureStore.deleteItemAsync(USER);
    }
  },

  // Wipe all session keys on logout
  async clear() {
    await SecureStore.deleteItemAsync(ACCESS);
    await SecureStore.deleteItemAsync(REFRESH);
    await SecureStore.deleteItemAsync(USER);
  },
};
