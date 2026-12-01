import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
export async function GET() {
  let user; try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const orders = await db.order.findMany({ where: { customerId: user.id }, select: { id: true, number: true, status: true, paymentStatus: true, totalPaise: true, createdAt: true, vendorOrders: { select: { id: true, status: true, subtotalPaise: true, seller: { select: { storeName: true } } } } }, orderBy: { createdAt: "desc" }, take: 50 });
  return NextResponse.json({ orders });
}
