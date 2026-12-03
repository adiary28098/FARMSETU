import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";

const messageSchema = z.object({ body: z.string().trim().min(1).max(2000) });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  let user;
  try { user = await requireRole(["CUSTOMER", "VENDOR"]); }
  catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Sign in to view this conversation." }, { status: 403 });
  }

  const { id } = await params;
  const conversation = await db.conversation.findUnique({
    where: { id },
    include: {
      customer: { select: { id: true, name: true } },
      seller: { select: { id: true, userId: true, storeName: true } },
      product: { select: { id: true, name: true, slug: true } },
      messages: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200, include: { sender: { select: { id: true, name: true } } } },
    },
  });
  if (!conversation || (conversation.customerId !== user.id && conversation.seller.userId !== user.id)) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }
  return NextResponse.json({
    conversation: { ...conversation, messages: [...conversation.messages].reverse() },
    viewerId: user.id,
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let user;
  try { user = await requireRole(["CUSTOMER", "VENDOR"]); }
  catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Sign in to reply to this conversation." }, { status: 403 });
  }

  const parsed = messageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Message must contain 1–2000 characters." }, { status: 400 });
  const { id } = await params;
  const conversation = await db.conversation.findUnique({ where: { id }, select: { id: true, customerId: true, seller: { select: { userId: true } } } });
  if (!conversation || (conversation.customerId !== user.id && conversation.seller.userId !== user.id)) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }
  const message = await db.$transaction(async tx => {
    const created = await tx.conversationMessage.create({
      data: { conversationId: id, senderId: user.id, body: parsed.data.body },
      include: { sender: { select: { id: true, name: true } } },
    });
    await tx.conversation.update({ where: { id }, data: { updatedAt: new Date() } });
    return created;
  });
  return NextResponse.json({ message }, { status: 201 });
}
