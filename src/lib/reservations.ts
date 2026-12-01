import { db } from "@/lib/db";

export const CHECKOUT_RESERVATION_MINUTES = 20;

export async function expireCheckoutReservations(now = new Date(), limit = 100, customerId?: string) {
  const candidates = await db.order.findMany({
    where: {
      status: "PENDING",
      paymentStatus: { in: ["CREATED", "FAILED"] },
      inventoryReleasedAt: null,
      reservedUntil: { lte: now },
      ...(customerId ? { customerId } : {}),
    },
    select: { id: true },
    orderBy: { reservedUntil: "asc" },
    take: Math.max(1, Math.min(limit, 500)),
  });
  let released = 0;

  for (const candidate of candidates) {
    const didRelease = await db.$transaction(async tx => {
      const claimed = await tx.order.updateMany({
        where: {
          id: candidate.id,
          status: "PENDING",
          paymentStatus: { in: ["CREATED", "FAILED"] },
          inventoryReleasedAt: null,
          reservedUntil: { lte: now },
        },
        data: { status: "CANCELLED", inventoryReleasedAt: now },
      });
      if (!claimed.count) return false;

      await tx.vendorOrder.updateMany({ where: { orderId: candidate.id, status: "PENDING" }, data: { status: "CANCELLED" } });
      const items = await tx.orderItem.findMany({ where: { orderId: candidate.id }, select: { productId: true, quantity: true } });
      const quantities = new Map<string, number>();
      for (const item of items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
      for (const [productId, quantity] of quantities) {
        await tx.product.update({ where: { id: productId }, data: { stock: { increment: quantity } } });
      }
      const couponUse = await tx.auditLog.findFirst({
        where: { action: "COUPON_REDEEMED", entity: "Coupon", metadata: { path: ["orderId"], equals: candidate.id } },
        select: { entityId: true },
      });
      if (couponUse) {
        await tx.coupon.updateMany({ where: { id: couponUse.entityId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
      }
      await tx.auditLog.create({ data: {
        action: "CHECKOUT_RESERVATION_EXPIRED",
        entity: "Order",
        entityId: candidate.id,
        metadata: { releasedProductCount: quantities.size, releasedAt: now.toISOString() },
      } });
      return true;
    }, { isolationLevel: "Serializable" });
    if (didRelease) released++;
  }

  return { examined: candidates.length, released };
}
