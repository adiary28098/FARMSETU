# Staging deployment and launch checklist

## Status labels

- **VERIFIED**: executed successfully in this local workspace.
- **IMPLEMENTED â€” NOT LIVE VERIFIED**: code/config exists, but no external staging service was available to exercise it.
- **PENDING**: requires a service, credential, account action, or further implementation.

## Local demo environment

A local demo is configured in this repository. `LOCAL_SETUP.txt` contains the run steps. The local `.env.local`, ignored `LOCAL_DEMO_CREDENTIALS.txt`, and hashed `.farmsetu-demo-accounts.json` are machine-specific and must never be committed or copied into Vercel. The PostgreSQL demo cluster is separate at 127.0.0.1:5433. Local demo authentication is permitted only for development on loopback and is disabled under `NODE_ENV=production`. It does not provide Supabase email/password-reset flows or real payments. No successful payment is simulated. Supabase and Razorpay still require their own staging accounts and test credentials.

`npm run demo:seed` is a local-only seed; it refuses production and requires `DEMO_MODE=local`. Do not run it against staging or production. The generic `db:seed` command is separate and only upserts categories when `FARMSETU_ENV` is explicitly development or staging.
## Staging environment values

Set these in a private local `.env.local` for local staging verification and as **Preview** or **Production** environment variables in a separate Vercel staging project. Local Prisma/seed/admin scripts load `.env.local` and then `.env` through `scripts/with-env.mjs`; explicitly exported environment values take precedence. Do not commit secrets or use live Razorpay credentials.

| Variable | Requirement / purpose |
|---|---|
| `DATABASE_URL` | Required PostgreSQL connection string for the staging database. Use a restricted app role and TLS. |
| `NEXT_PUBLIC_APP_URL` | Required canonical staging origin; e.g. `https://<staging-domain>`. |
| `NEXT_PUBLIC_SUPABASE_URL` | Required Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Required public Supabase Auth key; this is browser-visible by design. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only; needed for account deletion and one-time Super Admin provisioning. Never expose to client bundles. |
| `RAZORPAY_KEY_ID` | Staging must use a test key beginning `rzp_test_`; the application refuses non-test key IDs. |
| `RAZORPAY_KEY_SECRET` | Server-only test API secret. |
| `RAZORPAY_WEBHOOK_SECRET` | Server-only secret configured for the staging webhook endpoint. |
| `OTP_ENCRYPTION_KEY` | 32 random bytes, hex or base64, for delivery OTP encryption. |
| `CRON_SECRET` | At least 32 random characters; authorize reservation-expiry scheduled requests. |

`FARMSETU_ENV=development|staging` is required only when intentionally running the category seed. `FARMSETU_BOOTSTRAP_AUTH_ID` is a one-time local provisioning input; do not keep it in Vercel settings. AI, email, SMS, image storage, and payout credentials are not consumed because those integrations are not implemented.

## Vercel staging project

1. Create a **separate Vercel project** connected to the intended repository/branch and mark its staging domain. Do not connect production secrets or a production database.
2. Set the staging variables above in that projectâ€™s environment settings. Set the staging projectâ€™s Production environment to the staging services if Vercel Cron should run there; Cron invokes the projectâ€™s production deployment, not Preview deployments.
3. Set the Build Command to `npm run db:deploy && npm run build`. Vercelâ€™s default Install Command can remain `npm install`; the checked-in lockfile pins dependencies. Review/back up the staging database before the first deployment because `db:deploy` applies every pending migration.
4. Deploy and check `https://<staging-domain>/api/health` (200 means PostgreSQL responded; 503 means unavailable). Configure an external uptime monitor for this endpoint and inspect Vercel Runtime Logs for failed requests/builds. API handlers return generic client errors and do not log provider secrets.
5. Configure a test-mode Razorpay webhook with URL `https://<staging-domain>/api/payments/webhook` and events `payment.captured`, `payment.failed`, `refund.processed`, and `refund.failed`. Copy that endpointâ€™s webhook secret into `RAZORPAY_WEBHOOK_SECRET`.
6. In Supabase Auth URL Configuration, set Site URL to the staging origin and add `https://<staging-domain>/auth/callback` plus the password-reset callback `https://<staging-domain>/auth/callback?next=/account/password` to allowed redirect URLs. Enable email verification and configure an email provider/template.
7. Create and verify a staging admin account, then run `npm run admin:provision` from a trusted shell with `SUPABASE_SERVICE_ROLE_KEY` and `FARMSETU_BOOTSTRAP_AUTH_ID`. Remove the auth ID immediately. Apply least-privilege roles to any further staging accounts through approved admin procedures.
8. Vercel Hobby cron runs at most once per day, which is too infrequent for inventory expiry. Use a plan that supports the checked-in 10-minute schedule (Vercel documents once-daily Hobby versus per-minute Pro/Enterprise cron frequency in its [scheduling overview](https://vercel.com/i/event-driven-architecture)), or configure an external scheduler at least every 20 minutes. Call `/api/cron/expire-checkouts` with `Authorization: Bearer $CRON_SECRET`. If the job misses its schedule, carts can remain reserved longer.

## Database safety and rollback

The checked-in `prisma/migrations/20261201000000_init/migration.sql` is generated from the current schema and matches it exactly. `npm run db:deploy` is the deployment command. Do not use `db:migrate` against a shared/staging/production database: it is for local development and may prompt for schema changes. No migration was applied in this workspace because `DATABASE_URL` is not configured.

Prisma migrations are forward-only here; there is no automatic down migration. Before schema changes, take and verify a managed PostgreSQL backup/restore point. For a failed release, roll back the application only when the new schema remains backward-compatible; otherwise restore the pre-migration database backup into a new instance or apply a reviewed corrective migration. Never reset or delete a shared database as a rollback method.

The category seed is limited to category upserts and refuses to run unless `FARMSETU_ENV` is explicitly `development` or `staging`; do not seed production. It reactivates the listed category rows, so review the script before using it on a staging catalog with intentionally disabled categories.

## Staging verification still required

- Apply migration and inspect actual PostgreSQL tables/indexes/constraints/relations; verify backup restore procedure.
- Verify Supabase signup/email confirmation/login/logout/reset, server role permissions, account deletion, and private file access. **Storage upload/private-document support is not implemented; no storage bucket or access policy exists.**
- Exercise Razorpay test order creation, success/failure, signature rejection, duplicate webhooks, refund submission/status reconciliation, and late-payment refund after an expired inventory reservation.
- Run the complete customer/vendor/product/multi-seller/order/delivery/refund/settlement/admin journeys with disposable staging accounts and products.
- Test cross-customer/vendor isolation, role escalation, malformed input, rate limiting, CSP needs, and audit trail review. No application-level distributed rate limiter or upload validator is implemented; use Supabase Auth limits and a Vercel WAF/rate-limit rule for exposed endpoints until a shared limiter is added.
- Confirm staging cron executes and records reservation releases. The payment provider order is not remotely canceled by this app; if payment captures after local expiration, the application records it and submits a full refund instead of fulfilling against released stock. Reconcile provider-side status and refund outcomes operationally.

## Production launch checklist

- Complete and document all staging checks above; resolve discrepancies in payment, refund, ledger, stock, and delivery behavior.
- Obtain security/privacy/accessibility review; define data retention and account deletion policy; implement private document storage before collecting seller/driver documents.
- Configure production-only Supabase/PostgreSQL/Razorpay credentials, monitoring, alerting, tested backups, restore drills, and on-call/reconciliation procedures.
- Remove test-only payment assumptions only through a reviewed change. The current application intentionally rejects non-`rzp_test_` key IDs, so it cannot accept live Razorpay payments.
- Require explicit deployment approval before any production deployment or live credential use.

