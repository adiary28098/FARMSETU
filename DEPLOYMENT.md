# Staging deployment and launch checklist

## Status labels

- **VERIFIED**: executed successfully in this local workspace.
- **IMPLEMENTED â€” NOT LIVE VERIFIED**: code/config exists, but no external staging service was available to exercise it.
- **PENDING**: requires a service, credential, account action, or further implementation.

## Local demo environment

A legacy local sandbox implementation remains in the repository, but its `DEMO_*` settings and local dummy credential artifacts have been removed from the active workspace. `LOCAL_SETUP.txt` now describes real staging-provider integration from localhost. Do not enable demo mode or run `demo:seed` for staging/production. Historical rows remain in the separate local PostgreSQL cluster and are unrelated to the configured Supabase project.

`npm run demo:seed` is a local-only seed; it refuses production and requires `DEMO_MODE=local`. Do not run it against staging or production. The generic `db:seed` command is separate and only upserts categories when `FARMSETU_ENV` is explicitly development or staging.
## Staging environment values

Set these in a private local `.env.local` for local staging verification and as **Preview** or **Production** environment variables in a separate Vercel staging project. Local Prisma/seed/admin scripts load `.env.local` and then `.env` through `scripts/with-env.mjs`; explicitly exported environment values take precedence. Do not commit secrets or use live Razorpay credentials. See `DEPLOY_NOW.txt` for the end-to-end staging guide and copyable placeholder template.

| Variable | Requirement / purpose |
|---|---|
| `DATABASE_URL` | Required Prisma runtime connection. For Vercel/Supabase use the TLS transaction pooler (port 6543) with `pgbouncer=true` and a low connection limit. |
| `DIRECT_URL` | Required Prisma migration connection. Use the Supabase TLS session pooler (port 5432) or direct connection; never use transaction mode for migrations. |
| `NEXT_PUBLIC_APP_URL` | Required canonical public origin for the environment; e.g. `https://<staging-domain>`. Never set this to localhost in Vercel. |
| `AUTH_EMAIL_REDIRECT_URL` | Optional trusted origin for local cross-device confirmation/password-reset testing. Use the PC's LAN origin and add its exact callback URLs to the Supabase Auth allow list. Vercel's configured deployment origin takes precedence. |
| `SUPABASE_URL` | Required Supabase project URL; server-side Auth client and admin tooling. |
| `SUPABASE_PUBLISHABLE_KEY` | Required Supabase publishable key for Auth; low privilege, but currently read server-side and should not be prefixed `NEXT_PUBLIC_`. |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key; needed for account deletion, staff invitations, and one-time Admin provisioning. Never expose to client bundles. |
| `FARMSETU_EXPECTED_SUPABASE_PROJECT_REF` | Legacy-named, non-secret project reference for the one-time local staging storage setup; must match the host in `SUPABASE_URL`. Do not add it to Vercel. |
| `RAZORPAY_KEY_ID` | Staging must use a test key beginning `rzp_test_`; the application refuses non-test key IDs. |
| `RAZORPAY_KEY_SECRET` | Server-only test API secret. |
| `RAZORPAY_WEBHOOK_SECRET` | Server-only secret configured for the staging webhook endpoint. |
| `OTP_ENCRYPTION_KEY` | 32 random bytes, hex or base64, for delivery OTP encryption. |
| `CRON_SECRET` | At least 32 random characters; authorize reservation-expiry scheduled requests. |

`FARMSETU_ENV=development|staging` is a legacy-named guard required only when intentionally running the category seed or provisioning staging storage. `FARMSETU_BOOTSTRAP_AUTH_ID` is a one-time local provisioning input; do not keep it in Vercel settings. AI, email, SMS, and payout credentials are not consumed because those integrations are not implemented.

### Product image storage (staging setup)

Seller and administrator uploads are public product photos (JPEG, PNG, or WebP; up to 4 MB). Product photos are optional; listings without a photo use the storefront fallback image. When a photo is supplied, the Next.js API verifies the seller/admin permission, file size, declared MIME type, and file signature, then uploads with the server-only Supabase secret key. Browser clients never receive write access to Storage. Anyone can view photos attached to public product listings; do not upload personal or sensitive images.

Before creating buckets, verify privately that `SUPABASE_URL` and `SUPABASE_SECRET_KEY` point to the separate staging project. Set `FARMSETU_ENV=staging` and `FARMSETU_EXPECTED_SUPABASE_PROJECT_REF` to that project's reference, then run `npm run storage:setup`. The command verifies the project reference in the URL, creates/configures the legacy `farmsetu-products` public photo bucket (JPEG, PNG, WebP; 4 MB) and the private `khetbazaar-seller-verification` bucket (PDF, JPEG, PNG, WebP; 5 MB). It does not run as part of the production build. Do not run it against production. Configure both buckets in the separate production project before enabling uploads there.

If Supabase is configured with a custom project URL that does not begin with its project reference, create/configure the buckets through the Supabase dashboard instead. Keep `farmsetu-products` public for existing product-image URLs, with a 4 MB limit and JPEG/PNG/WebP MIME types. Create `khetbazaar-seller-verification` as private, with a 5 MB limit and PDF/JPEG/PNG/WebP MIME types. Do not grant browser `anon` or `authenticated` roles upload permissions; uploads and short-lived previews go through authenticated server APIs using the server-only secret key.

The project pins Node.js 22.x because the checked-in Supabase packages require Node 22 or later. Runtime Prisma uses `DATABASE_URL`; Prisma migrations use `DIRECT_URL`. For Supabase on Vercel, use the transaction pooler for `DATABASE_URL` (6543, `pgbouncer=true`, low `connection_limit`) and session pooler/direct connection for `DIRECT_URL` (5432). The app accesses business tables through Prisma only; disable Supabase Data API unless another feature needs it. If the Data API is enabled for any public tables, enable and verify RLS policies first.

Use the current Supabase `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` names. The application still accepts legacy `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` as compatibility fallbacks, but prefer the new key format for new environments.

## Vercel staging project

1. Create a **separate Vercel project** connected to the intended repository/branch and mark its staging domain. Do not connect production secrets or a production database.
2. Select Node.js 22.x in Vercel Project Settings. The current Supabase packages require Node 22 or newer; `package.json` pins the deployment runtime to 22.x.
3. Set the staging variables above in that projectâ€™s environment settings. The staging projectâ€™s Production environment is used by Vercel Cron; do not connect production services.
4. Set the Build Command to `npm run db:deploy && npm run build`. Keep the npm install command and checked-in lockfile. Prisma `migrate deploy` uses `DIRECT_URL`; the application runtime uses the transaction-pooled `DATABASE_URL`. Back up the staging database before the first deployment.
5. Deploy and check `https://<staging-domain>/api/health` (200 means PostgreSQL responded; 503 means unavailable). Configure an uptime monitor and inspect Vercel build/runtime logs.
6. Configure a Razorpay TEST webhook at `https://<staging-domain>/api/payments/webhook` for `payment.captured`, `payment.failed`, `refund.processed`, and `refund.failed`; save its distinct webhook secret as `RAZORPAY_WEBHOOK_SECRET`.
7. Enable Vercel system environment variables. In Supabase Auth Providers, enable Email. Email confirmation may remain enabled: signup provisions the account and returns a confirmation notice; users must follow the email link before signing in. In Auth URL Configuration, set Site URL to the environment origin and allow `https://<staging-domain>/auth/callback` for signup confirmation and `https://<staging-domain>/auth/callback?next=/account/password` for password resets. Configure working SMTP and email templates for signup confirmation and password-reset email; Supabase's built-in sender is rate limited. Repeat the URL setup for every deployed environment using its public origin; production must not use `localhost`. Password resets use Vercel's `VERCEL_PROJECT_PRODUCTION_URL`/`VERCEL_URL`.
8. Create and sign in to the intended owner account, then run `npm run admin:provision` from a trusted shell with the staging `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and `FARMSETU_BOOTSTRAP_AUTH_ID`. The command provisions that account as the single Admin and refuses a second active admin. Remove the one-time variables immediately. The Admin can invite staff using the server-only Supabase secret key and assign/revoke staff permission roles in the dashboard.
9. Inventory reservations last 20 minutes and the checked-in Vercel cron runs every 10 minutes. Current Vercel Hobby permits only daily cron; use Pro/Enterprise for this schedule or remove the Vercel cron entry and configure an external scheduler every 10 minutes. Call `/api/cron/expire-checkouts` with `Authorization: Bearer <CRON_SECRET>`.

## Database safety and rollback

The checked-in `prisma/migrations/20261201000000_init/migration.sql` is generated from the Prisma schema and matches its DDL; `DIRECT_URL` only separates migration connectivity from the runtime pool. `npm run db:deploy` is the deployment command. Do not use `db:migrate` against a shared/staging/production database: it is for local development and may prompt for schema changes. The initial migration was applied to the isolated local demo database. On 2026-12-02, a second `npm run db:deploy` reported applying that migration to the database currently configured in `.env.local`, which Prisma identified as a Supabase session-pooler host. We did not verify that project's staging designation, backup, preexisting tables, or records before the command; no seed, reset, or rollback was run. Confirm the intended Supabase project and inspect it before proceeding with deployment.

Prisma migrations are forward-only here; there is no automatic down migration. Before schema changes, take and verify a managed PostgreSQL backup/restore point. For a failed release, roll back the application only when the new schema remains backward-compatible; otherwise restore the pre-migration database backup into a new instance or apply a reviewed corrective migration. Never reset or delete a shared database as a rollback method.

The category seed is limited to category upserts and refuses to run unless `FARMSETU_ENV` is explicitly `development` or `staging`; do not seed production. It reactivates the listed category rows, so review the script before using it on a staging catalog with intentionally disabled categories.

## Staging verification still required

- Apply migration and inspect actual PostgreSQL tables/indexes/constraints/relations; verify backup restore procedure.
- Verify Supabase signup with email confirmation enabled (confirmation link and callback) and disabled (immediate session), login/logout/reset, server role permissions, account deletion, product-photo upload/public-read behavior, and private seller proof upload/preview/deletion.
- Exercise Razorpay test order creation, success/failure, signature rejection, duplicate webhooks, refund submission/status reconciliation, and late-payment refund after an expired inventory reservation.
- Run the complete customer/vendor/product/multi-seller/order/delivery/refund/settlement/admin journeys with disposable staging accounts and products.
- Test cross-customer/vendor isolation, role escalation, malformed input, rate limiting, CSP needs, and audit trail review. No application-level distributed rate limiter is implemented; use Supabase Auth limits and a Vercel WAF/rate-limit rule for exposed endpoints until a shared limiter is added.
- Confirm staging cron executes and records reservation releases. The payment provider order is not remotely canceled by this app; if payment captures after local expiration, the application records it and submits a full refund instead of fulfilling against released stock. Reconcile provider-side status and refund outcomes operationally.

## Production launch checklist

- Complete and document all staging checks above; resolve discrepancies in payment, refund, ledger, stock, and delivery behavior.
- Obtain security/privacy/accessibility review; validate seller-document retention and account-deletion behavior before collecting real identity documents.
- Configure production-only Supabase/PostgreSQL/Razorpay credentials, monitoring, alerting, tested backups, restore drills, and on-call/reconciliation procedures.
- Remove test-only payment assumptions only through a reviewed change. The current application intentionally rejects non-`rzp_test_` key IDs, so it cannot accept live Razorpay payments.
- Require explicit deployment approval before any production deployment or live credential use.

