import { api } from "./client";

export const paymentsApi = {
  // Step 1: ask the server to start a payment for a booking.
  // The server decides the amount (the app never sends it).
  // Returns: { walletDeducted, walletBalance, remainingAmount, checkout }
  // remainingAmount is 0 when the wallet covered everything. Then there is no checkout.
  start: async (bookingId, { useWallet = false } = {}) => {
    const res = await api.post(`/customer/bookings/${bookingId}/payments`, { useWallet });
    return res.data?.data || res.data;
  },

  // Step 2: after Razorpay checkout succeeds, the server checks the signature.
  verify: async (bookingId, { razorpayOrderId, razorpayPaymentId, razorpaySignature }) => {
    const res = await api.post(`/customer/bookings/${bookingId}/payments/verify`, {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });
    return res.data?.data || res.data;
  },
};
