import { NextResponse } from "next/server";
import { z } from "zod";
import { recordCapturedPayment, recordFailedPayment, verifyWebhookSignature } from "@/lib/razorpay";
import { recordFailedRefund, recordProcessedRefund, submitRazorpayRefund } from "@/lib/finance";

const paymentSchema = z.object({ entity: z.object({ id: z.string(), order_id: z.string(), amount: z.number().int().nonnegative(), currency: z.string() }).passthrough() });
const refundSchema = z.object({ entity: z.object({ id: z.string(), payment_id: z.string().optional(), amount: z.number().int().nonnegative(), receipt: z.string().optional() }).passthrough() });
const eventSchema = z.object({ event: z.string(), payload: z.object({ payment: paymentSchema.optional(), refund: refundSchema.optional() }).passthrough() }).passthrough();
export const runtime = "nodejs";
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  const eventId = request.headers.get("x-razorpay-event-id") ?? "";
  if (!eventId || eventId.length > 200 || !verifyWebhookSignature(rawBody, signature)) return NextResponse.json({ error: "Invalid webhook signature or event id" }, { status: 401 });
  let json: unknown;
  try { json = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const parsed = eventSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid event payload" }, { status: 400 });
  const { event, payload } = parsed.data;
  try {
    if (event === "payment.captured" && payload.payment) {
      const { entity } = payload.payment;
      if (entity.currency !== "INR") return NextResponse.json({ error: "Unsupported currency" }, { status: 400 });
      const result = await recordCapturedPayment(entity.order_id, entity.id, entity.amount, { id: eventId, eventType: event });
      if (result.lateRefundId) await submitRazorpayRefund(result.lateRefundId);
      return NextResponse.json({ received: true });
    }
    if (event === "payment.failed" && payload.payment) {
      const { entity } = payload.payment;
      await recordFailedPayment(entity.order_id, entity.id, { id: eventId, eventType: event });
      return NextResponse.json({ received: true });
    }
    if (event === "refund.processed" && payload.refund) {
      const { entity } = payload.refund;
      await recordProcessedRefund(entity.id, entity.amount, { id: eventId, eventType: event }, entity.receipt);
      return NextResponse.json({ received: true });
    }
    if (event === "refund.failed" && payload.refund) {
      await recordFailedRefund(payload.refund.entity.id, { id: eventId, eventType: event }, payload.refund.entity.receipt);
      return NextResponse.json({ received: true });
    }
    return NextResponse.json({ received: true, ignored: true });
  } catch {
    return NextResponse.json({ error: "Webhook could not be processed; provider may retry" }, { status: 500 });
  }
}
