# KhetBazaar staging audit, local demo, and QA

Updated: 2026-12-03 (Asia/Kolkata)

## Historical local sandbox (inactive)

| Area | Status | Exact result |
|---|---|---|
| Dedicated local PostgreSQL | **VERIFIED** | Separate cluster at `%LOCALAPPDATA%\FARMSETU\postgres-demo-local`, bound to 127.0.0.1:5433; database `farmsetu`. The existing PostgreSQL service on 5432 was left untouched. |
| Database migration | **VERIFIED** | `npm run db:deploy` applied the checked-in initial migration to the dedicated demo database. A UTF-8 BOM in the migration initially prevented application; it was removed and the clean apply succeeded. |
| Configured Supabase database migration | **APPLIED — TARGET NOT CONFIRMED** | On 2026-12-02, `npm run db:deploy` reported applying the initial migration to the DB URL in `.env.local` and identified a Supabase session-pooler host. The staging designation, backup, previous table/data inventory, and post-migration table contents were not verified. No seed/reset/rollback was run. Confirm the Supabase project before deployment. |
| Demo records | **VERIFIED** | `npm run demo:seed` succeeded. Seeded role accounts, demo farm, approved product, pending moderation product, customer address/cart, and delivery profile. |
| Local dummy sign-in | **INACTIVE** | `DEMO_*` variables were removed from `.env.local`; generated dummy credential artifacts were removed. The demo-only code/seed remain dormant and are not part of staging configuration. |
| Prior local browser workflows | **VERIFIED — HISTORICAL** | Earlier `npm run test:e2e` against a local dev server passed 6 checks. Those flows used dummy local accounts and are not evidence of Supabase/Razorpay integration. |
| Supabase | **CONFIGURED — NOT LIVE VERIFIED** | Current `SUPABASE_URL`, publishable key, and secret key names are configured locally. A read-only Auth health request from this workstation did not produce an HTTP response; no cause was established. Registration, confirmation, login, logout, password reset, and hosted provider policies are unverified. |
| Razorpay | **IMPLEMENTED — NOT LIVE VERIFIED** | Razorpay credential fields are currently empty locally; no Razorpay test account/credentials are configured. No real order, payment, refund, webhook delivery, or reconciliation was exercised. Local demo does not simulate successful payment. |

## Code and quality verification

| Check | Status | Exact result |
|---|---|---|
| Prisma validation | **VERIFIED** | `npm run db:validate` passed. |
| TypeScript | **VERIFIED — LOCAL ONLY** | `npm run typecheck` passed after optional profile and seller verification changes. |
| ESLint | **VERIFIED — LOCAL ONLY** | `npm run lint` passed after optional profile and seller verification changes. |
| Unit tests | **VERIFIED — LOCAL ONLY** | `npm test`: 15 passed. |
| Playwright | **VERIFIED — LOCAL ONLY** | 3 smoke/security checks passed; 3 local-demo account checks were skipped. Does not validate external providers or full payment/delivery transaction lifecycle. |
| Production build | **VERIFIED — LOCAL ONLY** | `NEXT_DIST_DIR=.next-verify npm run build` passed under local Node.js 26.14.0. A standard `.next` build hit a local Webpack WASM hashing exception; deployment remains pinned to Node 22.x, and a Node 22/hosted build remains pending. |
| Browser smoke tests | **VERIFIED — LOCAL ONLY** | `npm run test:e2e` passed 3 storefront/security checks; 3 local-demo account checks were skipped. Signup fields were visually verified as optional. |
| Dependency audit | **VERIFIED** | `npm audit` reported 0 vulnerabilities during package-lock synchronization. |

## Remaining staging requirements

| Area | Status | Finding |
|---|---|---|
| Supabase auth and redirects | **PENDING** | Configure a disposable staging project, auth URL settings, verified email delivery, and test signup/login/logout/password reset and server role checks. |
| Product photo storage | **IMPLEMENTED — NOT LIVE VERIFIED** | Staging-only bucket setup and server-authenticated uploads are implemented. The bucket must be configured and upload/public-read behavior verified on staging. |
| Private documents | **IMPLEMENTED — NOT LIVE VERIFIED** | Seller proof uploads use a private Supabase bucket, 5 MB supported document types, short-lived reviewer previews, and deletion after a review decision. Provision and verify the bucket and review flow on staging before collecting real documents. |
| Razorpay test checkout | **PENDING** | Provide test-only credentials, configure the staging webhook, and verify orders, signatures, duplicate events, failures, refunds, and reconciliation. Live key IDs are rejected by current code. |
| Full commerce journey | **PENDING** | Run real multi-account vendor onboarding/approval, product moderation, multi-vendor checkout, fulfilment, delivery proof, cancellation/refund, settlement calculation, and admin audit review against staging. |
| Concurrency/isolation/security | **PENDING** | Add/run integration checks for cross-tenant access, role escalation, concurrent stock reservation, expiry races, duplicate payment/refund events, delivery ownership, rate limits, and ledger invariants. |
| Staging deployment | **NOT DEPLOYED — PER USER REQUEST** | User supplied a staging hostname and confirmed separate staging projects and a backup/restore path. This workspace has not accessed the Vercel/Supabase dashboards or verified their environment-variable mapping. |
| Seller payout | **IMPLEMENTED — MANUAL TRANSFER RECORDING** | Actual bank transfer happens outside KhetBazaar; admin records the UTR/reference afterward. No bank transfer is initiated by code. |
| Inventory expiry | **IMPLEMENTED — LOCAL CODE VERIFIED** | 20-minute reservation and expiry worker release stock idempotently; scheduled staging execution and provider refund outcome are not live verified. |

See `LOCAL_SETUP.txt` for local demo commands and `DEPLOYMENT.md` for staging configuration and production checklist. Never use the local demo database or credentials for deployment.

## Account experience updates

| Area | Status | Result |
|---|---|---|
| Signup and workspace selection | **IMPLEMENTED — STATIC CHECKS VERIFIED** | Customer and farmer/seller registration with optional phone and seller details, editable user/seller profiles, pending seller applications, login workspace selection, role-checked access, and sign-out are implemented. Seller approval requires a proof upload. Super Admin can grant/revoke staff access for existing accounts; grants are audited and cannot create another Super Admin. |
| Customer and seller dashboards | **IMPLEMENTED — STATIC CHECKS VERIFIED** | Customer orders, nearby products, messages, reviews, and monthly purchase charts are available. Sellers have products/orders, settlement and ledger summaries, monthly sales charts, opt-in approximate farm-location settings, and buyer messages. |
| Admin visibility | **IMPLEMENTED — STATIC CHECKS VERIFIED** | Admin metrics include captured revenue, commission, refunds, and pending orders. Super Admin staff access controls report loading/errors and audit role changes. |
| Marketplace features | **IMPLEMENTED — LOCAL CHECKS PENDING** | Product-scoped participant-only conversations with automatic refresh, reviews gated by paid/delivered purchases, approximate nearby search, monthly analytics, server-validated public product photo uploads, and private seller proof upload/review/deletion are implemented. Staging bucket provisioning and live upload behavior still require verification. |
| Regression checks | **VERIFIED — LOCAL ONLY** | `npm.cmd run db:validate`, `db:generate`, `typecheck`, `lint`, and `test` passed (12 unit tests). Isolated production build and 3 browser smoke checks passed; 3 local-demo account tests were skipped. These do not validate staging database/provider behavior. |

## Deployment blockers and remaining scope

- The marketplace migration `prisma/migrations/20261202143000_marketplace_features/` and seller verification migration `prisma/migrations/20261203123000_seller_verification_and_website/` have not been verified against a database. Before staging deployment, verify the Vercel environment is wired only to the separate staging database, retain the backup/restore point, and review pending migrations.
- Prior `db:deploy` activity against the `.env.local` Supabase URL has an unconfirmed target designation (see the historical audit above). Do not assume it was staging or production; investigate privately before any further migration.
- No deployment was made (per user request). The user supplied `https://farmsetu-kappa.vercel.app/`, confirmed separate staging projects and a backup/restore path; the app's live connectivity/configuration has not been verified.
- Maps, live delivery tracking, notifications, support, and automated bank payouts remain unimplemented. Approximate location capture and nearby product search are implemented; they are not live delivery tracking.
- Unit/build/browser checks are local only. Auth email delivery, database migration application, RLS behavior using the actual staging connection role, checkout, Razorpay, scheduled expiry, and multi-account commerce journeys still require staging verification.

