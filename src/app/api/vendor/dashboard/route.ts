import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { calculateAvailableSettlementPaise } from "@/lib/settlements";
export async function GET() {
  let user; try { user = await requireRole(["VENDOR"]); } catch { return NextResponse.json({ error: "Vendor authentication required" }, { status: 403 }); }
  const seller = await db.seller.findUnique({ where: { userId: user.id }, include: { _count: { select: { products: true, vendorOrders: true } } } });
  if (!seller) return NextResponse.json({ error: "Seller application not found" }, { status: 404 });
  const [products, pendingOrders, payable, reserved] = await Promise.all([
    db.product.findMany({ where: { sellerId: seller.id }, select: { id: true, name: true, status: true, stock: true, pricePaise: true }, orderBy: { updatedAt: "desc" }, take: 20 }),
    db.vendorOrder.findMany({ where: { sellerId: seller.id }, select: { id: true, status: true, subtotalPaise: true, vendorPayablePaise: true, createdAt: true, delivery: { select: { id: true, status: true } }, order: { select: { number: true } } }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.ledgerEntry.aggregate({ where: { sellerId: seller.id }, _sum: { amountPaise: true } }),
    db.vendorSettlement.aggregate({ where: { sellerId: seller.id, status: { in: ["PENDING", "APPROVED"] } }, _sum: { amountPaise: true } }),
  ]);
  const ledger = await db.ledgerEntry.groupBy({ by: ["kind"], where: { sellerId: seller.id }, _sum: { amountPaise: true } });
  const totals = Object.fromEntries(ledger.map(row => [row.kind, row._sum.amountPaise ?? 0]));
  const salesPaise = totals.SALE ?? 0;
  const refundsPaise = Math.abs(Math.min(0, totals.REFUND ?? 0));
  const commissionPaise = Math.abs(Math.min(0, totals.COMMISSION ?? 0));
  const netEarningsPaise = salesPaise + (totals.REFUND ?? 0) + (totals.COMMISSION ?? 0);
  return NextResponse.json({ seller: { id: seller.id, storeName: seller.storeName, status: seller.status, productCount: seller._count.products, orderCount: seller._count.vendorOrders }, products, orders: pendingOrders, payablePaise: calculateAvailableSettlementPaise(payable._sum.amountPaise ?? 0, reserved._sum.amountPaise ?? 0), finance: { salesPaise, refundsPaise, commissionPaise, netEarningsPaise } });
}
