# Security notes

- Keep database URLs, Supabase service-role keys, Razorpay API/webhook secrets, OTP keys, and cron secrets in a server-side secret manager. Never commit them or expose them through `NEXT_PUBLIC_` variables.
- Application roles come from the database, not request payloads. Protected routes enforce role and ownership server-side; test cross-user and cross-seller boundaries before launch.
- Razorpay key IDs are currently restricted to `rzp_test_` values. Checkout totals are server-calculated, checkout signatures are compared in constant time, and webhooks use an HMAC signature plus event ID deduplication.
- Delivery OTPs are encrypted at rest and verified against a salted digest. Configure a random 32-byte `OTP_ENCRYPTION_KEY` before assigning deliveries.
- Checkout stock updates and reservation expiry run transactionally. A payment captured after reservation release is recorded and refunded rather than fulfilled. Monitor provider refund outcomes and reconcile failures.
- `next.config.ts` sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`. A CSP and distributed application rate limiter are not configured. Apply WAF/rate limits at the hosting edge and add a shared limiter before exposing high-volume endpoints.
- File uploads/private document storage are not implemented. Do not collect seller KYC, driver IDs, bank details, or private documents until encrypted storage, authorization policies, retention, and access review exist.
- A full security, privacy, and legal compliance audit has not been performed. Obtain professional review for applicable Indian privacy, consumer commerce, tax, food, and labeling requirements before launch.
