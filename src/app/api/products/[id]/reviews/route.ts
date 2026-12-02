import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { currentUser, requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

const reviewSchema = z.object({
  orderId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().min(5).max(1500),
});

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: productId } = await params;
  const user = await currentUser();
  if (!user?.active) return NextResponse.json({ eligibleOrders: [], authenticated: false });
  const eligibleOrders = await db.order.findMany({
    where: {
      customerId: user.id,
      paymentStatus: { in: ["CAPTURED", "PARTIALLY_REFUNDED"] },
      vendorOrders: { some: { status: "DELIVERED", items: { some: { productId } } } },
      reviews: { none: { userId: user.id, productId } },
    },
    select: { id: true, number: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return NextResponse.json({ eligibleOrders, authenticated: true });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let user;
  try { user = await requireRole(["CUSTOMER"]); }
  catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Sign in with a customer account to review a purchase." }, { status: 403 });
  }

  const parsed = reviewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a delivered order, a 1–5 star rating, and a review of at least 5 characters." }, { status: 400 });
  const { id: productId } = await params;
  const [product, deliveredOrder] = await Promise.all([
    db.product.findUnique({ where: { id: productId }, select: { id: true, sellerId: true } }),
    db.order.findFirst({
      where: {
        id: parsed.data.orderId,
        customerId: user.id,
        paymentStatus: { in: ["CAPTURED", "PARTIALLY_REFUNDED"] },
        vendorOrders: { some: { status: "DELIVERED", items: { some: { productId } } } },
      },
      select: { id: true },
    }),
  ]);
  if (!product || !deliveredOrder) {
    return NextResponse.json({ error: "A verified, delivered purchase of this product is required." }, { status: 403 });
  }

  try {
    const review = await db.productReview.create({
      data: {
        userId: user.id,
        productId: product.id,
        sellerId: product.sellerId,
        orderId: deliveredOrder.id,
        rating: parsed.data.rating,
        body: parsed.data.body,
      },
      include: { user: { select: { name: true } } },
    });
    return NextResponse.json({ review }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "You have already reviewed this product." }, { status: 409 });
    }
    throw error;
  }
}
