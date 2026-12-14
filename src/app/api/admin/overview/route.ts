import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const settingKeys = [
  "commissionBps",
  "deliveryFeePaise",
  "freeDeliveryThresholdPaise",
  "minimumOrderPaise",
  "taxBps",
  "maintenanceMode",
] as const;

const defaultSettings = {
  commissionBps: 1_000,
  deliveryFeePaise: 0,
  freeDeliveryThresholdPaise: 25_000,
  minimumOrderPaise: 0,
  taxBps: 0,
  maintenanceMode: false,
};

const privateNoStore = { "Cache-Control": "private, no-store, max-age=0" };

export async function GET() {
  try {
    await requireRole(["ADMIN", "SUPER_ADMIN"]);
  } catch {
    return NextResponse.json({ error: "Administrator access required" }, { status: 403, headers: privateNoStore });
  }

  try {
    const [
      orders,
      customers,
      sellerCount,
      productCount,
      paid,
      commission,
      refunds,
      pendingOrders,
      sellers,
      products,
      approvedSellers,
      settingRecords,
    ] = await Promise.all([
      db.order.count(),
      db.user.count({ where: { active: true, OR: [{ role: "CUSTOMER" }, { roleGrants: { some: { role: "CUSTOMER" } } }] } }),
      db.seller.count(),
      db.product.count({ where: { status: "APPROVED" } }),
      db.order.aggregate({ where: { paymentStatus: "CAPTURED" }, _sum: { totalPaise: true } }),
      db.ledgerEntry.aggregate({ where: { kind: "COMMISSION", sellerId: null }, _sum: { amountPaise: true } }),
      db.ledgerEntry.aggregate({ where: { kind: "REFUND", sellerId: null }, _sum: { amountPaise: true } }),
      db.order.count({ where: { paymentStatus: { in: ["CREATED", "AUTHORIZED"] } } }),
      db.seller.findMany({
        where: { status: { in: ["PENDING", "APPROVED", "REJECTED", "SUSPENDED"] } },
        select: {
          id: true,
          storeName: true,
          slug: true,
          description: true,
          website: true,
          locationName: true,
          locationState: true,
          status: true,
          verifiedAt: true,
          verificationSubmittedAt: true,
          verificationDocumentPath: true,
          createdAt: true,
          user: { select: { name: true, email: true, phone: true } },
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        take: 500,
      }),
      db.product.findMany({
        where: { status: "PENDING" },
        include: { seller: { select: { storeName: true } }, category: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
        take: 100,
      }),
      db.seller.findMany({
        where: { status: "APPROVED" },
        select: { id: true, storeName: true },
        orderBy: { storeName: "asc" },
        take: 200,
      }),
      db.platformConfig.findMany({ where: { key: { in: [...settingKeys] } } }),
    ]);

    const settings = {
      ...defaultSettings,
      ...Object.fromEntries(settingRecords.map(record => [record.key, record.value])),
    };
    return NextResponse.json({
      metrics: {
        orders,
        customers,
        sellers: sellerCount,
        products: productCount,
        revenuePaise: paid._sum.totalPaise ?? 0,
        platformCommissionPaise: commission._sum.amountPaise ?? 0,
        refundsPaise: Math.abs(Math.min(0, refunds._sum.amountPaise ?? 0)),
        pendingOrders,
      },
      sellers: sellers.map(({ verificationDocumentPath, ...seller }) => ({
        ...seller,
        hasVerificationDocument: Boolean(verificationDocumentPath),
      })),
      products,
      approvedSellers,
      settings,
    }, { headers: privateNoStore });
  } catch (error) {
    console.error("Admin overview query failed", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Admin data is temporarily unavailable. Please retry in a moment." },
      { status: 503, headers: privateNoStore },
    );
  }
}
