import { api } from "./client";

export const bookingsApi = {
  // User's bookings list
  myBookings: async (params) => {
    const res = await api.get("/customer/bookings", { params });
    return res.data?.data || [];
  },

  // Single booking detail by ID
  byId: async (id) => {
    const res = await api.get(`/customer/bookings/${id}`);
    return res.data?.data || res.data;
  },

  // Available time slots for a salon
  availability: async (salonId, { date, serviceIds = [], staffId, branchId } = {}) => {
    const res = await api.get(`/customer/salons/${salonId}/availability`, {
      params: {
        date,
        serviceIds: Array.isArray(serviceIds) ? serviceIds.join(",") : serviceIds,
        ...(staffId ? { staffId } : {}),
        ...(branchId ? { branchId } : {}),
      },
    });
    return res.data?.data || res.data;
  },

  // Validate a promo code for a booking
  validateCoupon: async (payload) => {
    const res = await api.post("/customer/coupons/validate", payload);
    return res.data?.data || res.data;
  },

  // Create a new booking
  create: async (payload) => {
    const res = await api.post("/customer/bookings", payload);
    return res.data?.data || res.data;
  },

  // Cancel an upcoming booking
  cancel: async (id, reason) => {
    const res = await api.post(`/customer/bookings/${id}/cancel`, reason ? { reason } : {});
    return res.data?.data || res.data;
  },

  // Submit a rating and optional review for a completed booking
  rate: async (id, rating, comment) => {
    const res = await api.post("/customer/reviews", {
      bookingId: id,
      rating,
      comment: comment?.trim() || undefined,
    });
    return res.data?.data || res.data;
  },
};
