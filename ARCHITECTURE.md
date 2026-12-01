# Architecture

## Runtime boundaries

- Next.js App Router renders the public/customer/vendor/admin pages and API handlers.
- Prisma is the application data layer for PostgreSQL.
- Supabase Auth supplies identity/session tokens. The database user and role grants supply server-trusted authorization.
- Razorpay and OTP encryption run only in server modules. Public browser configuration is limited to Supabase URL/anon key and Razorpay test key ID.

## Request flow

Protected requests authenticate through Supabase server cookies, resolve an active application user, validate input with Zod, check roles and resource ownership, then execute financial/state changes in database transactions. Sensitive actions write audit records. Responses avoid exposing internal exception details.

## Commerce invariants

- Money uses integer paise and checkout recalculates prices and fees on the server.
- A multi-vendor purchase creates one parent order and separate vendor orders.
- Checkout decrements inventory atomically and holds it for 20 minutes. The scheduled expiry endpoint atomically cancels stale unpaid orders and restores stock once.
- Payments are confirmed only after signature/provider verification or a signed Razorpay webhook. A capture after inventory release is recorded and fully refunded rather than fulfilled.
- Refund and settlement records are compensating ledger entries. Seller transfers themselves happen manually outside the app and are then recorded with a reference.

## External boundaries

Supabase Auth and PostgreSQL are required at runtime. Razorpay test credentials/webhook registration are required for checkout. No Supabase Storage upload flow, email/SMS notification integration, automated payout rail, shared rate limiter, AI service, or support/traceability module is present.
