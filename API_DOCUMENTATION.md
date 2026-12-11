# API documentation

Protected routes require a verified Supabase session and the documented application role. Validation failures return JSON errors; internal exceptions are not exposed.

| Area | Routes | Access |
|---|---|---|
| Health/catalog | `GET /api/health`, `GET /api/products`, `GET /api/categories` | Public |
| Authentication | `/api/auth/signup`, `/login`, `/logout`, `/password`, `/password-reset` | Public/session |
| Profile/address/privacy | `/api/account/profile`, `/account/deletion-request`, `/api/addresses` | Signed-in account owner |
| Cart/checkout/orders | `/api/cart`, `/api/cart/items/:id`, `/api/checkout`, `/api/orders`, `/api/orders/:id` | Customer |
| Payments | `/api/payments/verify`, `/api/payments/webhook` | Customer callback/provider webhook |
| Seller application | `POST /api/vendor/onboarding` | Signed-in customer applying to sell |
| Vendor | `/api/vendor/profile`, `/location`, `/verification-document`, `/dashboard`, `/products`, `/orders/:id`, `/deliveries/:id/pickup-code`, `/settlements` | Seller account owner |
| Messaging | `/api/messages`, `/api/messages/:id` | Conversation participants (buyer and seller) |
| Delivery partner | `/api/delivery/onboarding`, `/dashboard`, `/assignments/:id` | Delivery partner |
| Scheduled operations | `GET /api/cron/expire-checkouts` | Bearer `CRON_SECRET` |
| Admin | `/api/admin/dashboard`, `/vendors`, `/products`, `/deliveries`, `/delivery-partners`, `/coupons`, `/settings`, `/refunds`, `/settlements`, `/account-deletions` and associated detail actions | Role-specific admin |

Checkout accepts an idempotency key and server-computes all monetary totals. It creates one customer order and vendor suborders, then returns the Razorpay order details needed by the client. The client must call payment verification after the provider callback; the signed webhook is the trusted asynchronous confirmation path. Register `/api/payments/webhook` with Razorpay. Refund and settlement mutations require finance roles. See the route handlers for the precise request and response schema; endpoint access is checked on the server.

`POST /api/auth/signup` creates a customer or farmer/seller account and sends a confirmation link when Supabase email confirmation is enabled. The confirmation link returns through `/auth/callback`; the signup response explains that the user must confirm before signing in. If confirmation is disabled, signup creates an active session immediately. Seller signup creates a pending application immediately; after confirming and signing in, the seller can complete the profile and upload private identity proof. Existing customers can apply through `POST /api/vendor/onboarding`, which creates or updates their pending application. Admin approval is required before the seller can list products or process orders.

`POST /api/vendor/products` creates a listing for the signed-in, approved seller and sends it for moderation. A product photo upload (JPEG, PNG, or WebP; up to 4 MB) or HTTP(S) image URL is optional; listings without a photo use the storefront fallback image. `POST /api/admin/products` lets product administrators publish a listing immediately for an approved seller and writes an audit log entry.

Checkout reserves inventory for 20 minutes. The cron endpoint restores stock atomically for expired unpaid orders; if the provider captures a payment after expiry, KhetBazaar records the payment and submits a full refund rather than fulfilling the cancelled order. Monitor provider refund status and reconcile failures.

Customers can poll `GET /api/orders/:id` for seller and delivery status. The order page refreshes this status every 15 seconds while open. Tracking is status-based; GPS location updates and map-provider integration are not implemented.
