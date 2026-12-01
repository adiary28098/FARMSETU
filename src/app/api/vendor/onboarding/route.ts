import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
const applicationSchema = z.object({ storeName: z.string().trim().min(2).max(100), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100), description: z.string().trim().min(20).max(2000) });
export async function POST(request: Request) {
  let user; try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Sign in with a customer account to apply as a seller" }, { status: 403 }); }
  const parsed = applicationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a store name, unique web address, and farm description", details: parsed.error.flatten() }, { status: 400 });
  try {
    const seller = await db.$transaction(async tx => {
      const created = await tx.seller.create({ data: { ...parsed.data, userId: user.id, status: "PENDING" } });
      await tx.auditLog.create({ data: { actorId: user.id, action: "SELLER_APPLICATION_SUBMITTED", entity: "Seller", entityId: created.id } });
      return created;
    });
    return NextResponse.json({ seller }, { status: 201 });
  } catch { return NextResponse.json({ error: "An application already exists or the store URL is already in use" }, { status: 409 }); }
}
