# Architecture

## Runtime boundaries

- Next.js App Router renders the public/customer/vendor/admin pages and API handlers.
- Prisma is the application data layer for PostgreSQL.
- Supabase Auth supplies identity/session tokens. The database user and role grants supply server-trusted authorization.
- Product images are uploaded only by the authenticated server API using a server-only Supabase secret key. The public bucket serves listing photos; browser clients cannot write directly.
- Razorpay and OTP encryption run only in server modules. Public browser configuration is limited to Supabase URL/anon key and Razorpay test key ID.

## Request flow

Protected requests authenticate through Supabase server cookies, resolve an active application user, validate input with Zod, check roles and resource ownership, then execute financial/state changes in database transactions. Sensitive actions write audit records. Responses avoid exposing internal exception details.

## Commerce invariants

- Money uses integer paise and checkout recalculates prices and fees on the server.
- A multi-vendor purchase creates one parent order and separate vendor orders.
- Checkout decrements inventory atomically and holds it for 20 minutes. The scheduled expiry endpoint atomically cancels stale unpaid orders and restores stock once.
- Payments are confirmed only after signature/provider verification or a signed Razorpay webhook. A capture after inventory release is recorded and fully refunded rather than fulfilled.
- Refund and settlement records are compensating ledger entries. Seller transfers themselves happen manually outside the app and are then recorded with a reference.
- Product reviews require a captured or partially refunded order with a delivered seller order and are unique per customer/product.
- Buyer/seller conversations are product-scoped; each read/reply is restricted to the buyer or seller participant by the server API.
- Farm coordinates are opt-in, rounded before storage, never returned by public APIs, and used for distance-sorted nearby search. Buyer coordinates are sent only in a POST request and are not persisted.
- Monthly charts aggregate paid order totals and seller sale ledger entries in PostgreSQL rather than loading complete transaction histories into the browser.

## External boundaries

Supabase Auth, PostgreSQL, and a provisioned public product-image bucket are required at runtime. Razorpay test credentials/webhook registration are required for checkout. Email/SMS notification integration, automated payout rail, shared rate limiter, AI service, and support/traceability module are not present.
