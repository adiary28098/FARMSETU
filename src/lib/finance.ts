import { db } from "@/lib/db";
import { razorpayCredentials } from "@/lib/razorpay";

export async function submitRazorpayRefund(refundId: string) {
  const credentials = razorpayCredentials();
  if (!credentials) throw new Error("PAYMENT_NOT_CONFIGURED");
  const refund = await db.refund.findUnique({ where: { id: refundId }, include: { payment: true } });
  if (!refund) throw new Error("REFUND_NOT_FOUND");
  if (refund.status === "PROCESSED" || (refund.status === "SUBMITTED" && refund.providerRefundId)) return refund;
  if (refund.status === "SUBMITTED" && Date.now() - refund.updatedAt.getTime() < 120_000) throw new Error("REFUND_IN_PROGRESS");
  const claimed = await db.refund.updateMany({ where: { id: refund.id, status: refund.status }, data: { status: "SUBMITTED", failureMessage: null } });
  if (!claimed.count) {
    const current = await db.refund.findUniqueOrThrow({ where: { id: refund.id } });
    if (current.status === "SUBMITTED" || current.status === "PROCESSED") return current;
    throw new Error("REFUND_IN_PROGRESS");
  }
  const authorization = Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString("base64");
  const refundsUrl = `https://api.razorpay.com/v1/payments/${encodeURIComponent(refund.payment.providerPaymentId ?? "")}/refunds`;
  if (!refund.payment.providerPaymentId) throw new Error("PAYMENT_REFERENCE_NOT_FOUND");
  const headers = { Authorization: `Basic ${authorization}`, "Content-Type": "application/json" };
  const existingResponse = await fetch(refundsUrl, { headers: { Authorization: headers.Authorization }, cache: "no-store" });
  if (existingResponse.ok) {
    const result: unknown = await existingResponse.json();
    const rows = result && typeof result === "object" && "items" in result && Array.isArray(result.items) ? result.items : [];
    const existing = rows.find((item: unknown) => item && typeof item === "object" && "receipt" in item && item.receipt === refund.receipt) as { id?: string } | undefined;
    if (existing?.id) return db.refund.update({ where: { id: refund.id }, data: { providerRefundId: existing.id, status: "SUBMITTED", failureMessage: null } });
  }
  try {
    const response = await fetch(refundsUrl.replace(/\/refunds$/, "/refund"), { method: "POST", headers, body: JSON.stringify({ amount: refund.amountPaise, receipt: refund.receipt, notes: { farmsetu_refund_id: refund.id } }), cache: "no-store" });
    if (!response.ok) throw new Error("PROVIDER_REJECTED");
    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("id" in result) || typeof result.id !== "string") throw new Error("INVALID_PROVIDER_RESPONSE");
    return await db.refund.update({ where: { id: refund.id }, data: { providerRefundId: result.id, status: "SUBMITTED", failureMessage: null } });
  } catch {
    await db.refund.update({ where: { id: refund.id }, data: { status: "FAILED", failureMessage: "Provider did not confirm the refund request; reconcile by receipt before retrying." } });
    throw new Error("REFUND_PROVIDER_UNAVAILABLE");
  }
}

export async function recordProcessedRefund(providerRefundId: string, amountPaise: number, webhook: { id: string; eventType: string }, receipt?: string) {
  return db.$transaction(async tx => {
    const event = await tx.webhookEvent.createMany({ data: [{ id: webhook.id, provider: "razorpay", eventType: webhook.eventType }], skipDuplicates: true });
    if (!event.count) return { duplicate: true };
    const refund = await tx.refund.findFirst({ where: { OR: [{ providerRefundId }, { receipt: receipt ?? providerRefundId }] }, include: { order: { include: { vendorOrders: true } }, payment: true } });
    if (!refund || refund.amountPaise !== amountPaise) throw new Error("REFUND_NOT_FOUND_OR_AMOUNT_MISMATCH");
    if (refund.status === "PROCESSED") return { duplicate: true };
    await tx.refund.update({ where: { id: refund.id }, data: { status: "PROCESSED", providerRefundId, failureMessage: null } });
    await tx.ledgerEntry.create({ data: { orderId: refund.orderId, kind: "REFUND", amountPaise: -amountPaise, reference: `refund:${refund.id}:platform` } });
    const vendorRefund = refund.order.inventoryReleasedAt ? 0 : Math.min(amountPaise, refund.order.subtotalPaise);
    let allocated = 0;
    const vendors = refund.order.vendorOrders;
    for (let i = 0; i < vendors.length; i++) {
      const vendor = vendors[i];
      const share = i === vendors.length - 1 ? vendorRefund - allocated : Number((BigInt(vendorRefund) * BigInt(vendor.subtotalPaise)) / BigInt(refund.order.subtotalPaise));
      allocated += share;
      if (!share) continue;
      const commissionReversal = Number((BigInt(share) * BigInt(vendor.commissionPaise)) / BigInt(vendor.subtotalPaise));
      await tx.ledgerEntry.createMany({ data: [
        { orderId: refund.orderId, sellerId: vendor.sellerId, kind: "REFUND", amountPaise: -share, reference: `refund:${refund.id}:seller:${vendor.sellerId}` },
        ...(commissionReversal ? [{ orderId: refund.orderId, sellerId: vendor.sellerId, kind: "COMMISSION" as const, amountPaise: commissionReversal, reference: `refund:${refund.id}:commission:${vendor.sellerId}` }] : []),
      ], skipDuplicates: true });
    }
    const refundTotal = await tx.refund.aggregate({ where: { orderId: refund.orderId, status: "PROCESSED" }, _sum: { amountPaise: true } });
    const fullyRefunded = (refundTotal._sum.amountPaise ?? 0) >= refund.order.totalPaise;
    await tx.payment.update({ where: { id: refund.paymentId }, data: { status: fullyRefunded ? "REFUNDED" : "PARTIALLY_REFUNDED" } });
    await tx.order.update({ where: { id: refund.orderId }, data: { paymentStatus: fullyRefunded ? "REFUNDED" : "PARTIALLY_REFUNDED", status: fullyRefunded ? "REFUNDED" : "PARTIALLY_REFUNDED" } });
    return { duplicate: false };
  }, { isolationLevel: "Serializable" });
}

export async function recordFailedRefund(providerRefundId: string, webhook: { id: string; eventType: string }, receipt?: string) {
  return db.$transaction(async tx => {
    const event = await tx.webhookEvent.createMany({ data: [{ id: webhook.id, provider: "razorpay", eventType: webhook.eventType }], skipDuplicates: true });
    if (!event.count) return { duplicate: true };
    const refund = await tx.refund.findFirst({ where: { OR: [{ providerRefundId }, { receipt: receipt ?? providerRefundId }] } });
    if (!refund) throw new Error("REFUND_NOT_FOUND");
    await tx.refund.update({ where: { id: refund.id }, data: { status: "FAILED", failureMessage: "Payment provider reported a failed refund." } });
    return { duplicate: false };
  }, { isolationLevel: "Serializable" });
}
