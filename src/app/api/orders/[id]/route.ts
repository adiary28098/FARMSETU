import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { decryptDeliveryOtp } from "@/lib/delivery";
export async function GET(_request: Request, { params }: { params: Promise<{id:string}> }) {
  let user; try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const { id } = await params;
  const order = await db.order.findFirst({
    where: { id, customerId: user.id },
    include: {
      items: { select: { productName: true, unit: true, quantity: true, unitPricePaise: true, seller: { select: { storeName: true } } } },
      payment: { select: { status: true, providerPaymentId: true, verifiedAt: true } },
      refunds: { select: { id: true, status: true, amountPaise: true, reason: true, createdAt: true } },
      vendorOrders: { select: { status: true, seller: { select: { storeName: true } } } },
      deliveries: {
        select: {
          id: true,
          status: true,
          updatedAt: true,
          dropOtpEncrypted: true,
          vendorOrder: { select: { seller: { select: { storeName: true } } } },
        },
      },
    },
  });
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const deliveries = order.deliveries.map(({ dropOtpEncrypted, ...delivery }) => ({ ...delivery, customerOtp: delivery.status === "OUT_FOR_DELIVERY" && dropOtpEncrypted ? decryptDeliveryOtp(dropOtpEncrypted) : undefined }));
  return NextResponse.json({ order: { ...order, deliveries } });
}
