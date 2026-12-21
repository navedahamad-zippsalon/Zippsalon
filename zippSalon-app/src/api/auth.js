import { Platform } from "react-native";
import { api } from "./client";
import { tokenStore } from "./tokenStore";

// api for authentication - login, register, forgot password, reset password, set password, save profile, resend OTP, verify OTP, request OTP
export const authApi = {
  // Register a new customer
  register: async (userData) => {
    const res = await api.post("/auth/register", userData);
    return res.data?.data;
  },

  // Login with email or mobile number and password
  login: async (identifier, password) => {
    const res = await api.post("/auth/login", { identifier, password });
    return res.data?.data; // Shape: { token, user }
  },

  // WhatsApp OTP login
  requestWhatsappOtp: async (phone) => {
    const res = await api.post("/auth/whatsapp/request-otp", { phone });
    return res.data?.data;
  },

  verifyWhatsappOtp: async (phone, otp, challengeId) => {
    const res = await api.post("/auth/whatsapp/verify-otp", {
      phone,
      otp,
      challengeId,
    });
    return res.data?.data; // Shape: { accessToken, token, customer, user }
  },

  // Email OTP login
  requestEmailOtp: async (email) => {
    const res = await api.post("/auth/email/request-otp", { email });
    return res.data?.data;
  },

  verifyEmailOtp: async (email, otp, challengeId) => {
    const res = await api.post("/auth/email/verify-otp", {
      email,
      otp,
      challengeId,
    });
    return res.data?.data;
  },

  // Update customer profile
  updateProfile: async (data) => {
    const res = await api.put("/customer/me", data);
    return res.data?.data;
  },

  // Upload avatar image to /upload?folder=avatars
  uploadAvatar: async (uri) => {
    const form = new FormData();
    if (Platform.OS === "web") {
      const blobRes = await fetch(uri);
      const blob = await blobRes.blob();
      form.append("file", blob, "avatar.jpg");
    } else {
      form.append("file", {
        uri,
        name: "avatar.jpg",
        type: "image/jpeg",
      });
    }

    const token = await tokenStore.getAccess();
    const url = `${api.defaults.baseURL}/upload?folder=avatars`;

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      if (token) {
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      }
      xhr.timeout = 30000;

      xhr.onload = () => {
        try {
          const json = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300 && json?.success) {
            resolve(json?.data?.url || null);
          } else {
            reject(new Error(json?.message || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      };

      xhr.onerror = () => reject(new Error("Network error while uploading photo"));
      xhr.ontimeout = () => reject(new Error("Photo upload timed out"));
      xhr.send(form);
    });
  },

  // Forgot password
  forgotPassword: async (email) => {
    const res = await api.post("/auth/forgot-password", { email });
    return res.data;
  },

  // Reset password
  resetPassword: async (token, password) => {
    const res = await api.post("/auth/reset-password", { token, password });
    return res.data;
  },
};
