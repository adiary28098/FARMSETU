import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";

type RazorpayCredentials = { keyId: string; keySecret: string; webhookSecret: string };
export function razorpayCredentials(): RazorpayCredentials | null {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret, RAZORPAY_WEBHOOK_SECRET: webhookSecret } = process.env;
  return keyId?.startsWith("rzp_test_") && keySecret && webhookSecret ? { keyId, keySecret, webhookSecret } : null;
}

export async function createRazorpayOrder(amountPaise: number, receipt: string) {
  const credentials = razorpayCredentials();
  if (!credentials) throw new Error("PAYMENT_NOT_CONFIGURED");
  const authorization = Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString("base64");
  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { Authorization: `Basic ${authorization}`, "Content-Type": "application/json" },
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("PAYMENT_PROVIDER_UNAVAILABLE");
  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("id" in result) || typeof result.id !== "string") throw new Error("PAYMENT_PROVIDER_INVALID_RESPONSE");
  return { id: result.id, keyId: credentials.keyId };
}

export function verifyCheckoutSignature(providerOrderId: string, providerPaymentId: string, signature: string): boolean {
  const credentials = razorpayCredentials();
  if (!credentials || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", credentials.keySecret).update(`${providerOrderId}|${providerPaymentId}`).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const credentials = razorpayCredentials();
  if (!credentials || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", credentials.webhookSecret).update(rawBody).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function recordCapturedPayment(providerOrderId: string, providerPaymentId: string, amountPaise: number, webhook?: { id: string; eventType: string }) {
  return db.$transaction(async tx => {
    if (webhook) {
      const inserted = await tx.webhookEvent.createMany({ data: [{ id: webhook.id, provider: "razorpay", eventType: webhook.eventType }], skipDuplicates: true });
      if (!inserted.count) {
        const prior = await tx.payment.findUnique({ where: { providerOrderId }, include: { order: true } });
        const lateRefund = prior?.order.inventoryReleasedAt
          ? await tx.refund.findFirst({ where: { orderId: prior.orderId, reason: "Expired checkout payment" }, select: { id: true, status: true } })
          : null;
        return { orderId: prior?.orderId ?? "", duplicate: true, lateRefundId: lateRefund?.status !== "PROCESSED" ? lateRefund?.id : undefined };
      }
    }
    const payment = await tx.payment.findUnique({ where: { providerOrderId }, include: { order: { include: { vendorOrders: true, items: true } } } });
    if (!payment) throw new Error("PAYMENT_NOT_FOUND");
    if (payment.amountPaise !== amountPaise) throw new Error("PAYMENT_AMOUNT_MISMATCH");
    if (payment.status === "CAPTURED") {
      const lateRefund = payment.order.inventoryReleasedAt
        ? await tx.refund.findFirst({ where: { orderId: payment.orderId, reason: "Expired checkout payment" }, select: { id: true, status: true } })
        : null;
      return { orderId: payment.orderId, duplicate: true, lateRefundId: lateRefund?.status !== "PROCESSED" ? lateRefund?.id : undefined };
    }
    if ((payment.order.status === "CANCELLED" || payment.order.status === "REFUNDED") && !payment.order.inventoryReleasedAt) throw new Error("ORDER_NOT_PAYABLE");
    const changed = await tx.payment.updateMany({ where: { id: payment.id, status: { in: ["CREATED", "AUTHORIZED", "FAILED"] } }, data: { status: "CAPTURED", providerPaymentId, verifiedAt: new Date() } });
    if (!changed.count) {
      const current = await tx.payment.findUnique({ where: { id: payment.id } });
      if (current?.status === "CAPTURED" && current.providerPaymentId === providerPaymentId) return { orderId: payment.orderId, duplicate: true };
      throw new Error("PAYMENT_STATE_CONFLICT");
    }
    if (payment.order.inventoryReleasedAt) {
      await tx.order.update({ where: { id: payment.orderId }, data: { paymentStatus: "CAPTURED" } });
      await tx.ledgerEntry.createMany({ data: [
        { orderId: payment.orderId, kind: "CUSTOMER_PAYMENT", amountPaise, reference: `payment:${payment.orderId}` },
      ], skipDuplicates: true });
      const refund = await tx.refund.upsert({
        where: { receipt: `FSL${payment.order.number}` },
        create: { orderId: payment.orderId, paymentId: payment.id, receipt: `FSL${payment.order.number}`, amountPaise, reason: "Expired checkout payment" },
        update: {},
        select: { id: true, status: true },
      });
      return { orderId: payment.orderId, duplicate: false, lateRefundId: refund.status !== "PROCESSED" ? refund.id : undefined };
    }
    await tx.order.update({ where: { id: payment.orderId }, data: { paymentStatus: "CAPTURED", status: "PAYMENT_CONFIRMED" } });
    await tx.vendorOrder.updateMany({ where: { orderId: payment.orderId, status: "PENDING" }, data: { status: "PAYMENT_CONFIRMED" } });
    const entries = payment.order.vendorOrders.flatMap(vendor => [
      { orderId: payment.orderId, sellerId: vendor.sellerId, kind: "SALE" as const, amountPaise: vendor.subtotalPaise, reference: `sale:${vendor.id}` },
      { orderId: payment.orderId, sellerId: vendor.sellerId, kind: "COMMISSION" as const, amountPaise: -vendor.commissionPaise, reference: `commission:${vendor.id}` },
      { orderId: payment.orderId, sellerId: null, kind: "COMMISSION" as const, amountPaise: vendor.commissionPaise, reference: `commission-platform:${vendor.id}` },
    ]);
    if (entries.length) await tx.ledgerEntry.createMany({ data: entries, skipDuplicates: true });
    await tx.ledgerEntry.createMany({ data: [{ orderId: payment.orderId, kind: "CUSTOMER_PAYMENT", amountPaise, reference: `payment:${payment.orderId}` }, ...(payment.order.discountPaise ? [{ orderId: payment.orderId, kind: "PROMOTION" as const, amountPaise: -payment.order.discountPaise, reference: `promotion:${payment.orderId}` }] : []), ...(payment.order.taxPaise ? [{ orderId: payment.orderId, kind: "TAX" as const, amountPaise: payment.order.taxPaise, reference: `tax:${payment.orderId}` }] : []), ...(payment.order.deliveryPaise ? [{ orderId: payment.orderId, kind: "DELIVERY_FEE" as const, amountPaise: payment.order.deliveryPaise, reference: `delivery:${payment.orderId}` }] : [])], skipDuplicates: true });
    const cart = await tx.cart.findUnique({ where: { customerId: payment.order.customerId } });
    if (cart) for (const item of payment.order.items) {
      const cartItem = await tx.cartItem.findUnique({ where: { cartId_productId: { cartId: cart.id, productId: item.productId } } });
      if (!cartItem) continue;
      if (cartItem.quantity <= item.quantity) await tx.cartItem.delete({ where: { id: cartItem.id } });
      else await tx.cartItem.update({ where: { id: cartItem.id }, data: { quantity: { decrement: item.quantity } } });
    }
    return { orderId: payment.orderId, duplicate: false };
  }, { isolationLevel: "Serializable" });
}

export async function recordFailedPayment(providerOrderId: string, providerPaymentId: string, webhook: { id: string; eventType: string }) {
  return db.$transaction(async tx => {
    const inserted = await tx.webhookEvent.createMany({ data: [{ id: webhook.id, provider: "razorpay", eventType: webhook.eventType }], skipDuplicates: true });
    if (!inserted.count) return { duplicate: true };
    const payment = await tx.payment.findUnique({ where: { providerOrderId } });
    if (!payment) throw new Error("PAYMENT_NOT_FOUND");
    if (payment.status === "CAPTURED") return { duplicate: false };
    await tx.payment.updateMany({ where: { id: payment.id, status: { in: ["CREATED", "AUTHORIZED"] } }, data: { status: "FAILED", providerPaymentId } });
    await tx.order.updateMany({ where: { id: payment.orderId, paymentStatus: { in: ["CREATED", "AUTHORIZED"] } }, data: { paymentStatus: "FAILED" } });
    return { duplicate: false };
  }, { isolationLevel: "Serializable" });
}
