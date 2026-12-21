import React, { createContext, useContext, useState, useEffect } from "react";
import { tokenStore } from "../api/tokenStore";

const AuthContext = createContext({
  user: null,
  token: null,
  loading: true,
  isAuthenticated: false,
  signIn: async () => {},
  signOut: async () => {},
  setUser: async () => {},
  beginOnboarding: async () => {},
  finish: async () => {},
});

export function AuthProvider({ children }) {
  const [user, setUserState] = useState(null);
  const [token, setTokenState] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore session from SecureStore on startup
  useEffect(() => {
    async function restoreSession() {
      try {
        const [savedToken, savedUser] = await Promise.all([
          tokenStore.getAccess(),
          tokenStore.getUser(),
        ]);

        if (savedToken) {
          setTokenState(savedToken);
          setUserState(savedUser);
        }
      } catch (e) {
        console.warn("Failed to restore auth session:", e);
      } finally {
        setLoading(false);
      }
    }

    restoreSession();
  }, []);

  // Sign in: stores token & user profile in state and SecureStore
  const signIn = async (accessToken, userProfile = null, refreshToken = null) => {
    const tokenVal =
      typeof accessToken === "object" && accessToken
        ? accessToken.token || accessToken.accessToken
        : accessToken;

    const userVal =
      userProfile ||
      (typeof accessToken === "object" && accessToken?.user
        ? accessToken.user
        : null);

    setTokenState(tokenVal);
    setUserState(userVal);
    await tokenStore.set(tokenVal, refreshToken, userVal);
  };

  // Sign out: wipes SecureStore and resets state
  const signOut = async () => {
    setTokenState(null);
    setUserState(null);
    await tokenStore.clear();
  };

  // Update user profile in state and SecureStore
  const setUser = async (newUser) => {
    setUserState(newUser);
    await tokenStore.setUser(newUser);
  };

  // Helper for signup/OTP flow
  const beginOnboarding = async (accessToken, refreshToken) => {
    await signIn(accessToken, null, refreshToken);
  };

  // Helper for finishing profile setup
  const finish = async (updatedUser) => {
    if (updatedUser) {
      await setUser(updatedUser);
    }
  };

  const value = {
    user,
    token,
    loading,
    isAuthenticated: Boolean(token),
    signIn,
    signOut,
    setUser,
    beginOnboarding,
    finish,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
