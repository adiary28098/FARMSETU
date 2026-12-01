import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { canTransitionOrder } from "@/lib/commerce";
const updateSchema = z.object({ status: z.enum(["PROCESSING", "READY_FOR_PICKUP"]) });
export async function PATCH(request: Request, { params }: { params: Promise<{id:string}> }) {
  let user; try { user = await requireRole(["VENDOR"]); } catch { return NextResponse.json({ error: "Vendor authentication required" }, { status: 403 }); }
  const { id } = await params; const parsed = updateSchema.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return NextResponse.json({ error: "Unsupported vendor order update" }, { status: 400 });
  try {
    const updated = await db.$transaction(async tx => {
      const seller = await tx.seller.findUnique({ where: { userId: user.id } });
      if (!seller || seller.status !== "APPROVED") throw new Error("SELLER_NOT_APPROVED");
      const vendorOrder = await tx.vendorOrder.findFirst({ where: { id, sellerId: seller.id }, include: { order: { include: { payment: true, vendorOrders: true } } } });
      if (!vendorOrder) throw new Error("ORDER_NOT_FOUND");
      if (vendorOrder.order.payment?.status !== "CAPTURED") throw new Error("PAYMENT_PENDING");
      if (!canTransitionOrder(vendorOrder.status, parsed.data.status)) throw new Error("INVALID_TRANSITION");
      const changed = await tx.vendorOrder.updateMany({ where: { id, sellerId: seller.id, status: vendorOrder.status }, data: { status: parsed.data.status } });
      if (!changed.count) throw new Error("ORDER_RACE");
      const statuses = vendorOrder.order.vendorOrders.map(v => v.id === id ? parsed.data.status : v.status);
      const parentStatus = statuses.every(status => status === "READY_FOR_PICKUP") ? "READY_FOR_PICKUP" : statuses.some(status => status === "PROCESSING" || status === "READY_FOR_PICKUP") ? "PROCESSING" : "PAYMENT_CONFIRMED";
      await tx.order.update({ where: { id: vendorOrder.orderId }, data: { status: parentStatus } });
      if (parsed.data.status === "READY_FOR_PICKUP") await tx.delivery.upsert({ where: { vendorOrderId: vendorOrder.id }, create: { orderId: vendorOrder.orderId, vendorOrderId: vendorOrder.id }, update: {} });
      await tx.auditLog.create({ data: { actorId: user.id, action: `VENDOR_ORDER_${parsed.data.status}`, entity: "VendorOrder", entityId: id } });
      return tx.vendorOrder.findUniqueOrThrow({ where: { id } });
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ vendorOrder: updated });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const errors: Record<string, [number,string]> = { SELLER_NOT_APPROVED:[403,"Approved seller account required"], ORDER_NOT_FOUND:[404,"Vendor order not found"], PAYMENT_PENDING:[409,"Customer payment is not confirmed"], INVALID_TRANSITION:[409,"Order cannot move to that status"], ORDER_RACE:[409,"Order changed in another request"] };
    const [status,message]=errors[code]??[409,"Vendor order update failed"];
    return NextResponse.json({error:message},{status});
  }
}
