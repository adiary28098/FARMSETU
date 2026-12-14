import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";

const querySchema = z.object({ q: z.string().trim().max(100).optional(), category: z.string().trim().max(80).optional(), take: z.coerce.number().int().min(1).max(60).default(24) });
export async function GET(request: NextRequest) {
  const cacheHeaders = { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=60" };
  const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid search parameters", details: parsed.error.flatten() }, { status: 400 });
  const { q, category, take } = parsed.data;
  try {
    const products = await db.product.findMany({ where: { status: "APPROVED", stock: { gt: 0 }, seller: { status: "APPROVED" }, ...(q ? { name: { contains: q, mode: "insensitive" } } : {}), ...(category ? { category: { slug: category } } : {}) }, select: { id: true, name: true, slug: true, description: true, unit: true, pricePaise: true, stock: true, imageUrl: true, seller: { select: { storeName: true, slug: true } }, category: { select: { name: true, slug: true } } }, orderBy: { name: "asc" }, take });
    return NextResponse.json({ products }, { headers: cacheHeaders });
  } catch (error) {
    console.error("Could not load product API catalog", { name: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "The product catalog is temporarily unavailable. Please retry." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
