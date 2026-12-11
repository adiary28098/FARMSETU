# KhetBazaar

KhetBazaar (Khet Se Bazaar Tak) is a multi-vendor Indian agricultural marketplace built with Next.js 15, TypeScript, PostgreSQL/Prisma, Supabase Auth, and Razorpay. Prices are stored in integer paise and displayed in INR.

## Implemented workflows

- Public storefront, searchable product catalog/details, seller product submission, and administrator product moderation.
- Product photo uploads for sellers and administrators to a public Supabase Storage bucket, plus seller-proof uploads to a private bucket, with server-side file-signature checks and private proofs deleted after review.
- Admin product creation for approved sellers, with immediate publication and audit logging.
- Customer and farmer/seller sign-up use the same basic account fields without email confirmation; seller applicants are reviewed by an admin before listing products.
- Buyer-to-seller conversations tied to a product, with participant-only inbox/reply access and automatic refresh while open.
- Verified product reviews restricted to customers with paid, delivered orders; only one review per customer/product.
- Opt-in approximate farm locations and nearby-product search; customer location is used only for the request and is not stored.
- Monthly seller sales and customer purchase charts based on the financial ledger and paid orders.
- Customer and farmer/seller sign-up with optional phone, Supabase login without email verification, password reset, editable seller profiles and farm locations, saved addresses, account deletion request/review, and sign-out.
- Persistent authenticated carts and transactional checkout that groups a purchase into seller orders, checks/decrements stock, applies coupons/configured fees, and creates a Razorpay order.
- Razorpay payment signature verification, signed/deduplicated webhooks, payment failure/capture handling, and ledger posting.
- Seller onboarding/review, product and order operations, pickup codes, finance dashboards, settlement request/review/manual transfer recording.
- Delivery partner onboarding/review, dispatch assignment, encrypted OTP verification, delivery state transitions, and failure lockout.
- Customers can track seller preparation and delivery status, refreshed automatically while viewing an order; live GPS tracking is not integrated.
- Administrator operations for seller/product review, finance, refunds, delivery operations, coupons, privacy requests, and platform settings, with audit logging.
- Prisma/PostgreSQL migrations, category seed, production build, lint/typecheck, and focused unit tests.

AI recommendations, automated notifications, support, traceability, subscriptions, live GPS delivery tracking, and external payout automation are not integrated. Product photos can be uploaded to the configured public Supabase bucket or provided as an external URL. Refunds use the Razorpay API; seller settlements are recorded after an administrator performs the bank transfer outside the app.

## Account roles and workspaces

Public sign-up supports customers and farmer/seller applications. Selecting farmer/seller creates a pending application automatically; sellers complete their profile and upload private identity proof from account settings. Applications appear in the admin review queue immediately, while product and order operations remain locked until an administrator approves the application. Approval activates seller workspace access while preserving customer access. Farmers can optionally share an approximate farm location, which is rounded before storage and can be removed from the seller workspace. The Super Admin can grant or revoke staff roles for existing registered accounts in the admin control center; these changes are audit logged, and Super Admin access cannot be granted from that screen. Login asks which assigned workspace to open and verifies that role server-side. Super Admins can use the Admin / Super Admin sign-in choice.

Customers can view their order history, account/address settings, purchase chart, messages, nearby products, and verified product reviews. Sellers can view their full vendor order history, products, settlement availability, ledger-based sales/refund/commission/net-earnings totals, monthly sales chart, farm location settings, buyer messages, and photo upload. Sign-out is available from the public header and each account workspace. The storefront includes locally hosted farm and produce illustrations. Admin dashboards expose platform order/customer/seller/product/revenue/commission/refund metrics, with detailed finance and operations queues gated by role.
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


