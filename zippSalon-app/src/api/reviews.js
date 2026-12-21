import { api } from "./client";

// Customer review calls. The server routes live under /customer/reviews.
export const reviewsApi = {
  // The signed-in customer's own reviews (newest first)
  mine: async (params) => {
    const res = await api.get("/customer/reviews", { params: { limit: 50, ...params } });
    return res.data?.data || [];
  },

  // Every public review of a salon, salon and service reviews together.
  // summary has the salon's star breakdown and serviceRatings: [{ serviceId, serviceName, averageRating, totalReviews }]
  forSalon: async (salonId, params) => {
    const res = await api.get(`/public/salons/${salonId}/reviews`, { params: { limit: 100, ...params } });
    return { reviews: res.data?.data || [], summary: res.data?.summary || null };
  },

  // Public reviews for one service (no sign-in needed).
  // Returns { reviews, summary: { averageRating, totalReviews, ratingDistribution } }
  forService: async (serviceId, params) => {
    const res = await api.get(`/public/services/${serviceId}/reviews`, { params: { limit: 20, ...params } });
    return { reviews: res.data?.data || [], summary: res.data?.summary || null };
  },

  // Which parts of a booking can be reviewed, and which are already reviewed.
  // Returns { eligible, reason, salonReview: { submitted }, serviceReviews: [...] }
  eligibility: async (bookingId) => {
    const res = await api.get(`/customer/bookings/${bookingId}/review-eligibility`);
    return res.data?.data || res.data;
  },

  // Write a review for a completed booking.
  // Pass `service` ({ bookingServiceId, serviceId }) to review one service instead of the salon.
  create: async ({ bookingId, rating, text, service }) => {
    const res = await api.post("/customer/reviews", {
      bookingId,
      rating,
      reviewText: text?.trim() || undefined,
      ...(service
        ? {
            reviewType: "SERVICE",
            bookingServiceId: service.bookingServiceId,
            serviceId: service.serviceId,
          }
        : { reviewType: "SALON" }),
    });
    return res.data?.data || res.data;
  },

  // Change the rating or text of an existing review
  update: async (id, { rating, text }) => {
    const res = await api.put(`/customer/reviews/${id}`, { rating, reviewText: text?.trim() || "" });
    return res.data?.data || res.data;
  },

  remove: async (id) => {
    const res = await api.delete(`/customer/reviews/${id}`);
    return res.data?.data || res.data;
  },
};
