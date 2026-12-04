# Testing

## Offline checks

```sh
npm run db:validate
npm run typecheck
npm run lint
npm test
npm audit
npm run build
npm run test:e2e
```

On this Windows/OneDrive workspace, Next.js `.next` contains cloud-sync reparse points. The production build passed using the supported alternate output directory:

```powershell
$env:NEXT_DIST_DIR = '.next-qa'
npm run build
npm run test:e2e
```

`test:e2e` uses Playwright against a local production server by default. Set `PLAYWRIGHT_BASE_URL` to target staging. Browser checks cover storefront branding, customer/seller signup entry points, mobile overflow on key pages, anonymous denial for customer/vendor/delivery/admin APIs, and rejection of an unsigned Razorpay webhook. Local demo account journeys are skipped by default because demo authentication is intentionally disabled in production. To run them, start the app with `npm run dev -- -p 3001`, then set `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3001` and `FARMSETU_E2E_LOCAL_DEMO=1` before running `npm run test:e2e`. Vitest covers auth recovery and product creation/photo validation in addition to the commerce and security helpers.

## Required staging integration tests

The offline suite does not verify live database transactions, provider callbacks, or role-bearing accounts. With isolated staging services and disposable users, add/run tests for: checkout stock concurrency and expiry races; late-capture refund; duplicate capture/failure/refund webhook delivery; refund reconciliation and ledger allocations; customer/vendor resource isolation; role escalation attempts; delivery ownership/OTP transitions; settlements; and complete signup-to-delivery user journeys. Never point destructive fixtures at production.
