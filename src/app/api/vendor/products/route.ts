import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

const createProduct = z.object({ name: z.string().trim().min(2).max(120), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(140), categoryId: z.string().min(1), description: z.string().trim().min(10).max(3000), unit: z.string().trim().min(1).max(30), pricePaise: z.number().int().positive().max(100_000_000), stock: z.number().int().min(0).max(100_000), imageUrl: z.string().url().optional() });
export async function POST(request: Request) {
  let user;
  try { user = await requireRole(["VENDOR"]); } catch { return NextResponse.json({ error: "Authentication and vendor role required" }, { status: 403 }); }
  const parsed = createProduct.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid product", details: parsed.error.flatten() }, { status: 400 });
  const seller = await db.seller.findUnique({ where: { userId: user.id } });
  if (!seller || seller.status !== "APPROVED") return NextResponse.json({ error: "Approved seller account required" }, { status: 403 });
  const category = await db.category.findUnique({ where: { id: parsed.data.categoryId } });
  if (!category?.active) return NextResponse.json({ error: "Active category not found" }, { status: 400 });
  try {
    const product = await db.product.create({ data: { ...parsed.data, sellerId: seller.id, status: "PENDING" } });
    return NextResponse.json({ product }, { status: 201 });
  } catch { return NextResponse.json({ error: "Could not create product; check that its slug is unique" }, { status: 409 }); }
}
