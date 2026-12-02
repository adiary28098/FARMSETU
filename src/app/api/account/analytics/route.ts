import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  let user;
  try { user = await requireRole(["CUSTOMER"]); }
  catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Customer sign-in required." }, { status: 403 });
  }

  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const rows = await db.$queryRaw<Array<{ month: Date; amountPaise: bigint }>>(Prisma.sql`
    SELECT date_trunc('month', "createdAt" AT TIME ZONE 'UTC') AS month,
      SUM("totalPaise")::bigint AS "amountPaise"
    FROM "Order"
    WHERE "customerId" = ${user.id}
      AND "paymentStatus" IN ('CAPTURED'::"PaymentStatus", 'PARTIALLY_REFUNDED'::"PaymentStatus")
      AND "createdAt" >= ${start}
    GROUP BY 1
    ORDER BY 1
  `);
  const totals = new Map(rows.map(row => [row.month.toISOString().slice(0, 7), Number(row.amountPaise)]));
  const purchases = Array.from({ length: 12 }, (_, index) => {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + index, 1));
    const key = month.toISOString().slice(0, 7);
    return { label: month.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }), amountPaise: totals.get(key) ?? 0 };
  });
  if (purchases.some(point => !Number.isSafeInteger(point.amountPaise))) throw new RangeError("Purchase total exceeds supported chart precision.");
  return NextResponse.json({ purchases });
}
