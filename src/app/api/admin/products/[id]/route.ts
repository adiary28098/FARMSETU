import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
const decision = z.object({ status: z.enum(["APPROVED", "REJECTED"]), reason: z.string().trim().max(500).optional() });
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let actor;
  try { actor = await requireRole(["ADMIN", "SUPER_ADMIN", "PRODUCT_MODERATOR"]); } catch { return NextResponse.json({ error: "Administrator role required" }, { status: 403 }); }
  const { id } = await params;
  const parsed = decision.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid moderation decision" }, { status: 400 });
  const result = await db.$transaction(async tx => {
    const changed = await tx.product.updateMany({ where: { id, status: "PENDING" }, data: { status: parsed.data.status } });
    if (!changed.count) return null;
    const updated = await tx.product.findUnique({ where: { id } });
    if (!updated) return null;
    await tx.auditLog.create({ data: { actorId: actor.id, action: `PRODUCT_${parsed.data.status}`, entity: "Product", entityId: id, metadata: { reason: parsed.data.reason } } });
    return updated;
  });
  if (!result) return NextResponse.json({ error: "Pending product not found" }, { status: 404 });
  return NextResponse.json({ product: result });
}
