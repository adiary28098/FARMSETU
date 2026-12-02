import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";

const startSchema = z.object({
  productId: z.string().min(1),
  body: z.string().trim().min(1).max(2000),
});

export async function GET() {
  let user;
  try { user = await requireRole(["CUSTOMER", "VENDOR"]); }
  catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Sign in to view your messages." }, { status: 403 });
  }

  const seller = await db.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
  const conversations = await db.conversation.findMany({
    where: {
      OR: [
        { customerId: user.id },
        ...(seller ? [{ sellerId: seller.id }] : []),
      ],
    },
    include: {
      customer: { select: { id: true, name: true } },
      seller: { select: { id: true, storeName: true, userId: true } },
      product: { select: { id: true, name: true, slug: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, createdAt: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  return NextResponse.json({ conversations });
}

export async function POST(request: Request) {
  let user;
  try { user = await requireRole(["CUSTOMER"]); }
  catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Sign in with a customer account to contact a seller." }, { status: 403 });
  }

  const parsed = startSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a message for the seller." }, { status: 400 });
  const product = await db.product.findFirst({
    where: { id: parsed.data.productId, status: "APPROVED", seller: { status: "APPROVED" } },
    select: { id: true, sellerId: true, seller: { select: { userId: true } } },
  });
  if (!product) return NextResponse.json({ error: "Product or seller is not available." }, { status: 404 });
  if (product.seller.userId === user.id) return NextResponse.json({ error: "You cannot message yourself about your own listing." }, { status: 403 });

  const conversation = await db.$transaction(async tx => {
    const thread = await tx.conversation.upsert({
      where: { customerId_sellerId_productId: { customerId: user.id, sellerId: product.sellerId, productId: product.id } },
      create: { customerId: user.id, sellerId: product.sellerId, productId: product.id },
      update: { updatedAt: new Date() },
      select: { id: true },
    });
    await tx.conversationMessage.create({ data: { conversationId: thread.id, senderId: user.id, body: parsed.data.body } });
    await tx.conversation.update({ where: { id: thread.id }, data: { updatedAt: new Date() } });
    return thread;
  });
  return NextResponse.json({ conversationId: conversation.id }, { status: 201 });
}
