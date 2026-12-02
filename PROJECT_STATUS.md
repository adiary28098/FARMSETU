# FARMSETU staging audit, local demo, and QA

Updated: 2026-12-02 (Asia/Kolkata)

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
| TypeScript | **VERIFIED** | `npm run typecheck` passed after local demo changes. |
| ESLint | **VERIFIED** | `npm run lint` passed after local demo changes. |
| Unit tests | **VERIFIED** | `npm test`: 8 passed. |
| Playwright | **VERIFIED — LOCAL ONLY** | 6 passed against the development server. Does not validate external providers or full payment/delivery transaction lifecycle. |
| Production build | **PENDING — NODE 22 RECHECK** | The latest attempt generated Prisma Client and compiled Next.js, then failed in webpack `WasmHash._updateWithBuffer` under the local Node.js 26.14.0 runtime. Deployment is pinned to Node 22.x because of current Supabase package requirements; build was not verified under Node 22. |
| Dependency audit | **VERIFIED** | Last recorded `npm audit`: 0 vulnerabilities. Re-run after dependency changes. |

## Remaining staging requirements

| Area | Status | Finding |
|---|---|---|
| Supabase auth and redirects | **PENDING** | Configure a disposable staging project, auth URL settings, verified email delivery, and test signup/login/logout/password reset and server role checks. |
| Private uploads/documents | **PENDING** | Upload/private storage is not implemented; do not collect sensitive documents. |
| Razorpay test checkout | **PENDING** | Provide test-only credentials, configure the staging webhook, and verify orders, signatures, duplicate events, failures, refunds, and reconciliation. Live key IDs are rejected by current code. |
| Full commerce journey | **PENDING** | Run real multi-account vendor onboarding/approval, product moderation, multi-vendor checkout, fulfilment, delivery proof, cancellation/refund, settlement calculation, and admin audit review against staging. |
| Concurrency/isolation/security | **PENDING** | Add/run integration checks for cross-tenant access, role escalation, concurrent stock reservation, expiry races, duplicate payment/refund events, delivery ownership, rate limits, and ledger invariants. |
| Staging deployment | **IMPLEMENTED — NOT DEPLOYED** | Vercel instructions/config exist; no Vercel project, provider dashboard, external monitor, backup restore, or hosted deployment was accessed. |
| Seller payout | **IMPLEMENTED — MANUAL TRANSFER RECORDING** | Actual bank transfer happens outside FARMSETU; admin records transfer details/UTR afterward. No bank transfer is initiated by code. |
| Inventory expiry | **IMPLEMENTED — LOCAL CODE VERIFIED** | 20-minute reservation and expiry worker release stock idempotently; scheduled staging execution and provider refund outcome are not live verified. |

See `LOCAL_SETUP.txt` for local demo commands and `DEPLOYMENT.md` for staging configuration and production checklist. Never use the local demo database or credentials for deployment.

## Account experience updates

| Area | Status | Result |
|---|---|---|
| Signup and workspace selection | **IMPLEMENTED — STATIC CHECKS VERIFIED** | Signup is customer-only. Seller access activates after seller application approval. Staff role assignment is Master Admin-only, limited to existing registered accounts, audited, and cannot grant Super Admin. Login asks for the target workspace and server-checks effective role grants. |
| Customer and seller dashboards | **IMPLEMENTED — STATIC CHECKS VERIFIED** | Customer order history remains scoped to the signed-in customer. Seller dashboard includes complete vendor order history, product list, settlement availability, and ledger-derived gross sales/refunds/commission/net earnings. |
| Admin visibility | **IMPLEMENTED — STATIC CHECKS VERIFIED** | Admin metrics now include captured revenue, platform commission, refunds, and pending orders. Master Admin can manage staff grants from the admin dashboard. |
| Regression checks | **VERIFIED** | `npm.cmd run typecheck` and `npm.cmd run lint` passed after changes. Browser/unit tests were not rerun for these latest changes. |

