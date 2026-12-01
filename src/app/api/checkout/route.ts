import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { calculateCommissionPaise, calculateDiscountPaise, calculateVendorTotals } from "@/lib/commerce";
import { db } from "@/lib/db";
import { createRazorpayOrder, razorpayCredentials } from "@/lib/razorpay";
import { CHECKOUT_RESERVATION_MINUTES, expireCheckoutReservations } from "@/lib/reservations";

const checkoutSchema = z.object({ addressId: z.string().min(1), couponCode: z.string().trim().toUpperCase().max(40).optional() });

export async function GET() {
  let user; try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  await expireCheckoutReservations(new Date(), 100, user.id).catch(() => undefined);
  const order = await db.order.findFirst({ where: { customerId: user.id, status: "PENDING", paymentStatus: { in: ["CREATED", "FAILED"] } }, include: { payment: { select: { providerOrderId: true } } }, orderBy: { createdAt: "desc" } });
  if (!order) return NextResponse.json({ pendingCheckout: null });
  return NextResponse.json({ pendingCheckout: { orderId: order.id, orderNumber: order.number, idempotencyKey: order.idempotencyKey, totalPaise: order.totalPaise, razorpayOrderId: order.payment?.providerOrderId } });
}

export async function POST(request: Request) {
  const credentials = razorpayCredentials();
  if (!credentials) return NextResponse.json({ error: "Payments are not configured. Add Razorpay test credentials before checkout." }, { status: 503 });
  let user;
  try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const parsed = checkoutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid checkout details", details: parsed.error.flatten() }, { status: 400 });
  await expireCheckoutReservations(new Date(), 100, user.id).catch(() => undefined);
  const key = request.headers.get("Idempotency-Key");
  if (!key || key.length < 12 || key.length > 120) return NextResponse.json({ error: "Provide an Idempotency-Key between 12 and 120 characters" }, { status: 400 });

  let order;
  try {
    order = await db.$transaction(async tx => {
      const prior = await tx.order.findUnique({ where: { idempotencyKey: key }, include: { payment: true } });
      if (prior) {
        if (prior.customerId !== user.id) throw new Error("IDEMPOTENCY_CONFLICT");
        if (prior.inventoryReleasedAt) throw new Error("RESERVATION_EXPIRED");
        if (prior.status !== "PENDING") throw new Error("ORDER_ALREADY_PROCESSED");
        return prior;
      }
      const outstanding = await tx.order.findFirst({ where: { customerId: user.id, status: "PENDING", paymentStatus: { in: ["CREATED", "FAILED"] } }, select: { id: true } });
      if (outstanding) throw new Error("CHECKOUT_ALREADY_PENDING");
      const address = await tx.address.findFirst({ where: { id: parsed.data.addressId, userId: user.id } });
      if (!address) throw new Error("ADDRESS_NOT_FOUND");
      if (!user.phone) throw new Error("PROFILE_PHONE_REQUIRED");
      const cart = await tx.cart.findUnique({ where: { customerId: user.id }, include: { items: { include: { product: { include: { seller: true } } } } } });
      if (!cart?.items.length) throw new Error("CART_EMPTY");
      const unavailable = cart.items.find(item => item.product.status !== "APPROVED" || item.product.seller.status !== "APPROVED" || item.quantity > item.product.stock || item.quantity < 1);
      if (unavailable) throw new Error("CART_STALE");

      const configRows = await tx.platformConfig.findMany({ where: { key: { in: ["commissionBps", "deliveryFeePaise", "freeDeliveryThresholdPaise", "minimumOrderPaise", "taxBps"] } } });
      const config = new Map(configRows.map(row => [row.key, row.value]));
      const maintenance = await tx.platformConfig.findUnique({ where: { key: "maintenanceMode" } });
      if (maintenance?.value === true) throw new Error("MAINTENANCE_MODE");
      const setting = (key: string, fallback: number) => { const value = config.get(key); return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : fallback; };
      const minimumOrderPaise = setting("minimumOrderPaise", 0);
      const deliveryFee = setting("deliveryFeePaise", 0);
      const freeDeliveryThreshold = setting("freeDeliveryThresholdPaise", Number.MAX_SAFE_INTEGER);
      const taxBps = setting("taxBps", 0);
      const platformCommission = config.has("commissionBps") ? setting("commissionBps", 1_000) : null;
      const totals = calculateVendorTotals(cart.items.map(item => ({ sellerId: item.product.sellerId, unitPricePaise: item.product.pricePaise, quantity: item.quantity, commissionBps: platformCommission ?? item.product.seller.commissionBps })));
      const subtotalPaise = totals.reduce((sum, entry) => sum + entry.subtotalPaise, 0);
      if (subtotalPaise > 2_147_483_647) throw new Error("TOTAL_OUT_OF_RANGE");
      if (subtotalPaise < minimumOrderPaise) throw new Error("MINIMUM_ORDER");
      let discountPaise = 0;
      let couponId: string | undefined;
      if (parsed.data.couponCode) {
        const coupon = await tx.coupon.findUnique({ where: { code: parsed.data.couponCode } });
        const now = new Date();
        if (!coupon || !coupon.active || coupon.startsAt > now || coupon.endsAt < now || (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) || subtotalPaise < coupon.minimumPaise) throw new Error("COUPON_INVALID");
        discountPaise = coupon.percentOff !== null ? calculateDiscountPaise(subtotalPaise, coupon.percentOff * 100, coupon.maximumDiscountPaise ?? undefined) : Math.min(subtotalPaise, coupon.amountOffPaise ?? 0, coupon.maximumDiscountPaise ?? Number.MAX_SAFE_INTEGER);
        if (coupon.percentOff !== null && (coupon.percentOff < 0 || coupon.percentOff > 100)) throw new Error("COUPON_INVALID");
        const consumed = await tx.coupon.updateMany({ where: { id: coupon.id, active: true, ...(coupon.usageLimit !== null ? { usedCount: { lt: coupon.usageLimit } } : {}) }, data: { usedCount: { increment: 1 } } });
        if (!consumed.count) throw new Error("COUPON_RACE");
        couponId = coupon.id;
      }
      const deliveryPaise = subtotalPaise >= freeDeliveryThreshold ? 0 : deliveryFee;
      const taxPaise = calculateCommissionPaise(subtotalPaise - discountPaise, taxBps);
      const totalPaise = subtotalPaise - discountPaise + deliveryPaise + taxPaise;
      if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) throw new Error("INVALID_TOTAL");
      const number = `FSU${Date.now()}${randomBytes(4).toString("hex").toUpperCase()}`;
      const created = await tx.order.create({ data: {
        number, idempotencyKey: key, customerId: user.id, subtotalPaise, deliveryPaise, taxPaise, discountPaise, totalPaise,
        reservedUntil: new Date(Date.now() + CHECKOUT_RESERVATION_MINUTES * 60_000),
        addressSnapshot: { recipientName: user.name, phone: user.phone, label: address.label, line1: address.line1, line2: address.line2, city: address.city, state: address.state, pinCode: address.pinCode },
      } });
      for (const vendor of totals) {
        const vendorOrder = await tx.vendorOrder.create({ data: { orderId: created.id, sellerId: vendor.sellerId, subtotalPaise: vendor.subtotalPaise, commissionPaise: vendor.commissionPaise, vendorPayablePaise: vendor.payablePaise } });
        for (const item of cart.items.filter(entry => entry.product.sellerId === vendor.sellerId)) {
          const reserved = await tx.product.updateMany({ where: { id: item.productId, status: "APPROVED", stock: { gte: item.quantity }, seller: { status: "APPROVED" } }, data: { stock: { decrement: item.quantity } } });
          if (!reserved.count) throw new Error("CART_STALE");
          await tx.orderItem.create({ data: { orderId: created.id, vendorOrderId: vendorOrder.id, productId: item.productId, sellerId: vendor.sellerId, productName: item.product.name, unit: item.product.unit, quantity: item.quantity, unitPricePaise: item.product.pricePaise, commissionPaise: calculateCommissionPaise(item.product.pricePaise * item.quantity, platformCommission ?? item.product.seller.commissionBps) } });
        }
      }
      await tx.payment.create({ data: { orderId: created.id, amountPaise: totalPaise } });
      if (couponId) await tx.auditLog.create({ data: { actorId: user.id, action: "COUPON_REDEEMED", entity: "Coupon", entityId: couponId, metadata: { orderId: created.id } } });
      return tx.order.findUniqueOrThrow({ where: { id: created.id }, include: { payment: true } });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    const known: Record<string, [number, string]> = {
      IDEMPOTENCY_CONFLICT: [409, "Idempotency key was already used by another account"],
      ORDER_ALREADY_PROCESSED: [409, "This checkout has already been processed"],
      RESERVATION_EXPIRED: [409, "This checkout session expired. Start checkout again to reserve current stock."],
      CHECKOUT_ALREADY_PENDING: [409, "You already have an unpaid order. Resume it using the same checkout session before creating another."],
      MAINTENANCE_MODE: [503, "Checkout is temporarily unavailable while the platform is under maintenance"],
      ADDRESS_NOT_FOUND: [400, "Select one of your saved delivery addresses"],
      CART_EMPTY: [400, "Your cart is empty"],
      CART_STALE: [409, "A cart product changed or no longer has enough stock. Review your cart and try again."],
      COUPON_INVALID: [400, "Coupon is invalid, expired, exhausted, or below its minimum order value"],
      COUPON_RACE: [409, "Coupon usage limit was reached. Remove the coupon and retry."],
      MINIMUM_ORDER: [400, "Cart subtotal is below the platform minimum order value"],
      PROFILE_PHONE_REQUIRED: [400, "Add an Indian phone number to your profile before checkout"],
      TOTAL_OUT_OF_RANGE: [400, "Order exceeds the supported maximum value"],
      INVALID_TOTAL: [400, "Checkout total is invalid"],
    };
    const [status, message] = known[reason] ?? [409, "Checkout could not be completed; refresh the cart and retry"];
    return NextResponse.json({ error: message }, { status });
  }

  if (!order.payment?.providerOrderId) {
    try {
      const provider = await createRazorpayOrder(order.totalPaise, order.number);
      const saved = await db.payment.updateMany({ where: { orderId: order.id, providerOrderId: null }, data: { providerOrderId: provider.id } });
      const latest = await db.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true, inventoryReleasedAt: true, reservedUntil: true } });
      if (latest.status !== "PENDING" || latest.inventoryReleasedAt || (latest.reservedUntil && latest.reservedUntil <= new Date())) {
        return NextResponse.json({ error: "This checkout reservation expired. Any payment received for it will be refunded automatically." }, { status: 409 });
      }
      const payment = saved.count ? { id: provider.id, keyId: provider.keyId } : await db.payment.findUniqueOrThrow({ where: { orderId: order.id }, select: { providerOrderId: true } }).then(row => ({ id: row.providerOrderId!, keyId: credentials.keyId }));
      return NextResponse.json({ orderId: order.id, orderNumber: order.number, amountPaise: order.totalPaise, currency: "INR", razorpayOrderId: payment.id, razorpayKeyId: payment.keyId }, { status: 201 });
    } catch {
      return NextResponse.json({ error: "Order is reserved, but the payment provider did not respond. Retry checkout with the same Idempotency-Key." }, { status: 503 });
    }
  }
  return NextResponse.json({ orderId: order.id, orderNumber: order.number, amountPaise: order.totalPaise, currency: "INR", razorpayOrderId: order.payment.providerOrderId, razorpayKeyId: credentials.keyId }, { status: 200 });
}
