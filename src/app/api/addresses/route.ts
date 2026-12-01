import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

const addressSchema = z.object({ label: z.string().trim().min(2).max(40), line1: z.string().trim().min(5).max(150), line2: z.string().trim().max(150).optional(), city: z.string().trim().min(2).max(80), state: z.string().trim().min(2).max(80), pinCode: z.string().regex(/^[1-9]\d{5}$/), isDefault: z.boolean().default(false) });
export async function GET() {
  let user; try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const addresses = await db.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] });
  return NextResponse.json({ addresses });
}
export async function POST(request: Request) {
  let user; try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const parsed = addressSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid Indian address and six-digit PIN code", details: parsed.error.flatten() }, { status: 400 });
  const address = await db.$transaction(async tx => {
    if (parsed.data.isDefault) await tx.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
    const existingCount = await tx.address.count({ where: { userId: user.id } });
    return tx.address.create({ data: { ...parsed.data, isDefault: parsed.data.isDefault || existingCount === 0, userId: user.id } });
  });
  return NextResponse.json({ address }, { status: 201 });
}
