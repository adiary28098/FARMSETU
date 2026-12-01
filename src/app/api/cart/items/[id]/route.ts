import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
const quantitySchema = z.object({ quantity: z.number().int().min(1).max(100) });
export async function PATCH(request: Request, { params }: { params: Promise<{id:string}> }) {
  let user;
  try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const { id } = await params;
  const parsed = quantitySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Quantity must be between 1 and 100" }, { status: 400 });
  const item = await db.cartItem.findFirst({ where: { id, cart: { customerId: user.id } }, include: { product: { include: { seller: true } } } });
  if (!item) return NextResponse.json({ error: "Cart item not found" }, { status: 404 });
  if (item.product.status !== "APPROVED" || item.product.seller.status !== "APPROVED" || parsed.data.quantity > item.product.stock) return NextResponse.json({ error: "Product is unavailable at the requested quantity" }, { status: 409 });
  const updated = await db.cartItem.update({ where: { id }, data: { quantity: parsed.data.quantity } });
  return NextResponse.json({ item: updated });
}
export async function DELETE(_request: Request, { params }: { params: Promise<{id:string}> }) {
  let user;
  try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const { id } = await params;
  const result = await db.cartItem.deleteMany({ where: { id, cart: { customerId: user.id } } });
  return result.count ? new Response(null, { status: 204 }) : NextResponse.json({ error: "Cart item not found" }, { status: 404 });
}
