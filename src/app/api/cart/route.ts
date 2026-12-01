import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

const addItemSchema = z.object({ productId: z.string().min(1), quantity: z.number().int().min(1).max(100) });
export async function GET() {
  let user;
  try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const cart = await db.cart.findUnique({
    where: { customerId: user.id },
    include: {
      items: {
        include: {
          product: {
            include: {
              seller: { select: { storeName: true, status: true } },
              category: { select: { name: true } },
            },
          },
        },
      },
    },
  });
  return NextResponse.json({ cart });
}

export async function POST(request: Request) {
  let user;
  try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const parsed = addItemSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid cart item", details: parsed.error.flatten() }, { status: 400 });
  try {
    const result = await db.$transaction(async tx => {
      const product = await tx.product.findUnique({ where: { id: parsed.data.productId }, include: { seller: true } });
      if (!product || product.status !== "APPROVED" || product.seller.status !== "APPROVED") throw new Error("PRODUCT_UNAVAILABLE");
      const cart = await tx.cart.upsert({ where: { customerId: user.id }, create: { customerId: user.id }, update: {} });
      const existing = await tx.cartItem.findUnique({ where: { cartId_productId: { cartId: cart.id, productId: product.id } } });
      const quantity = (existing?.quantity ?? 0) + parsed.data.quantity;
      if (quantity > product.stock) throw new Error("INSUFFICIENT_STOCK");
      await tx.cartItem.upsert({ where: { cartId_productId: { cartId: cart.id, productId: product.id } }, create: { cartId: cart.id, productId: product.id, quantity }, update: { quantity } });
      return tx.cart.findUnique({ where: { id: cart.id }, include: { items: { include: { product: true } } } });
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ cart: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status = message === "PRODUCT_UNAVAILABLE" ? 404 : message === "INSUFFICIENT_STOCK" ? 409 : 500;
    return NextResponse.json({ error: status === 404 ? "Product is unavailable" : status === 409 ? "Requested quantity exceeds available stock" : "Could not update cart" }, { status });
  }
}
