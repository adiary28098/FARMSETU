import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { razorpayCredentials, recordCapturedPayment, verifyCheckoutSignature } from "@/lib/razorpay";
import { submitRazorpayRefund } from "@/lib/finance";

const payloadSchema = z.object({ orderId: z.string().min(1), razorpay_order_id: z.string().min(1), razorpay_payment_id: z.string().min(1), razorpay_signature: z.string().length(64) });
export async function POST(request: Request) {
  let user;
  try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const parsed = payloadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payment verification details" }, { status: 400 });
  const { orderId, razorpay_order_id: providerOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;
  const order = await db.order.findFirst({ where: { id: orderId, customerId: user.id }, include: { payment: true } });
  if (!order || order.payment?.providerOrderId !== providerOrderId) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (!verifyCheckoutSignature(providerOrderId, paymentId, signature)) return NextResponse.json({ error: "Payment signature verification failed" }, { status: 400 });
  const credentials = razorpayCredentials();
  if (!credentials) return NextResponse.json({ error: "Payment provider is not configured" }, { status: 503 });
  const authorization = Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString("base64");
  const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, { headers: { Authorization: `Basic ${authorization}` }, cache: "no-store" });
  if (!response.ok) return NextResponse.json({ error: "Could not confirm payment status with provider" }, { status: 503 });
  const providerPayment: unknown = await response.json();
  if (!providerPayment || typeof providerPayment !== "object" || !("status" in providerPayment) || !("order_id" in providerPayment) || !("amount" in providerPayment) || !("currency" in providerPayment)) return NextResponse.json({ error: "Provider returned an invalid payment record" }, { status: 502 });
  const payment = providerPayment as { status: unknown; order_id: unknown; amount: unknown; currency: unknown };
  if (payment.order_id !== providerOrderId || payment.amount !== order.totalPaise || payment.currency !== "INR") return NextResponse.json({ error: "Provider payment does not match this order" }, { status: 409 });
  if (payment.status !== "captured") return NextResponse.json({ status: payment.status === "authorized" ? "pending_capture" : "not_paid" }, { status: 202 });
  try {
    const result = await recordCapturedPayment(providerOrderId, paymentId, order.totalPaise);
    if (result.lateRefundId) {
      await submitRazorpayRefund(result.lateRefundId);
      return NextResponse.json({ status: "refund_pending", orderId, fulfillmentStatus: "cancelled" }, { status: 202 });
    }
    return NextResponse.json({ status: "paid", orderId });
  } catch { return NextResponse.json({ error: "Payment is recorded by the provider but needs reconciliation" }, { status: 409 }); }
}
