export const featureFlags = {
  paymentRequests: String(import.meta.env.VITE_PAYMENT_REQUESTS_ENABLED || '').toLowerCase() === 'true',
  billingBookingCoupon: String(import.meta.env.VITE_BILLING_BOOKING_COUPON_ENABLED ?? 'true').toLowerCase() !== 'false',
}
