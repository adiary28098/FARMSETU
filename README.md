# FARMSETU

FARMSETU is a multi-vendor Indian agricultural marketplace built with Next.js 15, TypeScript, PostgreSQL/Prisma, Supabase Auth, and Razorpay. Prices are stored in integer paise and displayed in INR.

## Implemented workflows

- Public storefront, searchable product catalog/details, seller product submission, and administrator product moderation.
- Supabase sign-up, login, email verification, password reset, profile and saved-address management, and account deletion request/review.
- Persistent authenticated carts and transactional checkout that groups a purchase into seller orders, checks/decrements stock, applies coupons/configured fees, and creates a Razorpay order.
- Razorpay payment signature verification, signed/deduplicated webhooks, payment failure/capture handling, and ledger posting.
- Seller onboarding/review, product and order operations, pickup codes, finance dashboards, settlement request/review/manual transfer recording.
- Delivery partner onboarding/review, dispatch assignment, encrypted OTP verification, delivery state transitions, and failure lockout.
- Customers can track seller preparation and delivery status, refreshed automatically while viewing an order; live GPS tracking is not integrated.
- Administrator operations for seller/product review, finance, refunds, delivery operations, coupons, privacy requests, and platform settings, with audit logging.
- Initial PostgreSQL migration, category seed, production build, lint/typecheck, and focused unit tests.

AI recommendations, automated notifications, image storage/upload, support, traceability, subscriptions, and external payout automation are not integrated. Refunds use the Razorpay API; seller settlements are recorded after an administrator performs the bank transfer outside the app.

## Account roles and workspaces

Public sign-up creates customer accounts only. Seller accounts remain pending until an administrator approves the seller application; approval activates seller workspace access while preserving customer access. The Master Admin can grant or revoke staff roles for existing registered accounts in the admin control center; these changes are audit logged, and Super Admin access cannot be granted from that screen. Login asks which assigned workspace to open and verifies that role server-side.

Customers can view their order history and account/address settings. Sellers can view their full vendor order history, products, settlement availability, and ledger-based sales/refund/commission/net-earnings totals. Admin dashboards expose platform order/customer/seller/product/revenue/commission/refund metrics, with detailed finance and operations queues gated by role.
## Setup

For a local real-provider integration test on Windows, follow [LOCAL_SETUP.txt](LOCAL_SETUP.txt). It uses your isolated staging Supabase Auth/database and Razorpay Test Mode credentials. The legacy local sandbox is disabled in the active `.env.local` configuration.

For a real staging environment, configure PostgreSQL, Supabase Auth, and Razorpay test credentials as described in [DEPLOYMENT.md](DEPLOYMENT.md) and [DEPLOY_NOW.txt](DEPLOY_NOW.txt). Use Node.js 22.x. The app intentionally rejects Razorpay live keys until a reviewed production-payment change is made. Never deploy the local `.env.local` or any local sandbox credentials.

## Verify locally

```sh
npm run typecheck
npm run lint
npm test
npm run db:validate
npm run build
npm run test:e2e
```

`test:e2e` expects a production build and runs local smoke/security checks; set `PLAYWRIGHT_BASE_URL` to target a staging deployment. Local demo account journeys require a development server and `FARMSETU_E2E_LOCAL_DEMO=1`; see [TESTING.md](TESTING.md). The E2E suite does not replace database/provider integration testing. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for verified scope and remaining launch work.


