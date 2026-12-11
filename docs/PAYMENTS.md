# Razorpay payments

## Test mode

Use `rzp_test_*` credentials first. Configure the platform account at:

- `GET/PUT /api/v1/admin/payment-gateway/razorpay`
- `POST /api/v1/admin/payment-gateway/razorpay/test`

Vendors configure their account at:

- `GET/PUT /api/v1/vendor/me/payment-gateway/razorpay`
- `POST /api/v1/vendor/me/payment-gateway/razorpay/test`

## Webhooks

Platform webhook URL:

`POST https://api.zippsalon.com/webhooks/razorpay`

Vendor webhook URL is returned by `GET /api/v1/vendor/me/payment-gateway/razorpay`
as `webhookUrl`.

Enable at minimum:

- `payment.authorized`
- `payment.captured`
- `payment.failed`
- `order.paid`
- `refund.created`
- `refund.processed`
- `refund.failed`
- `payment_link.paid`
- `payment_link.expired`
- `payment_link.cancelled`
- `qr_code.credited`
- `qr_code.closed`
- `payment.dispute.created`
- `payment.dispute.won`
- `payment.dispute.lost`

## Feature flags

The rollout flags default to off:

- `BOOKING_ENGINE_V2`
- `PAYMENT_REQUESTS_ENABLED`
- `PAYMENT_RECONCILIATION_ENABLED`
- `BILLING_BOOKING_COUPON_ENABLED`
