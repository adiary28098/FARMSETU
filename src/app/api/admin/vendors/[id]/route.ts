import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { SELLER_WORKFLOW_TRANSACTION_OPTIONS } from "@/lib/seller-applications";
import { SELLER_VERIFICATION_BUCKET, sellerVerificationStorage } from "@/lib/seller-verification";
const reviewSchema = z.object({ status: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]), reason: z.string().trim().min(3).max(500) });
export async function PATCH(request: Request, { params }: { params: Promise<{id:string}> }) {
  let actor; try { actor = await requireRole(["ADMIN", "SUPER_ADMIN", "SELLER_VERIFICATION"]); } catch { return NextResponse.json({ error: "Seller verification permission required" }, { status: 403 }); }
  const { id } = await params; const parsed = reviewSchema.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return NextResponse.json({ error: "Provide a review decision and reason", details: parsed.error.flatten() }, { status: 400 });
  const pendingSeller = await db.seller.findFirst({ where: { id, status: "PENDING" }, select: { id: true, verificationDocumentPath: true } });
  if (!pendingSeller) return NextResponse.json({ error: "Pending seller application not found" }, { status: 404 });
  if (parsed.data.status === "APPROVED" && !pendingSeller.verificationDocumentPath) {
    return NextResponse.json({ error: "A private seller verification proof is required before approval." }, { status: 409 });
  }
  if (pendingSeller.verificationDocumentPath) {
    try {
      const { error } = await sellerVerificationStorage().storage.from(SELLER_VERIFICATION_BUCKET).remove([pendingSeller.verificationDocumentPath]);
      if (error) {
        console.error("Could not delete reviewed seller verification document", error);
        return NextResponse.json({ error: "Could not securely delete the proof document. Review was not saved; try again later." }, { status: 503 });
      }
    } catch (error) {
      if (error instanceof Error && error.message === "SELLER_VERIFICATION_STORAGE_NOT_CONFIGURED") {
        return NextResponse.json({ error: "Private seller verification storage is not configured; review was not saved." }, { status: 503 });
      }
      throw error;
    }
  }
  const result = await db.$transaction(async tx => {
    const changed = await tx.seller.updateMany({
      where: { id, status: "PENDING", verificationDocumentPath: pendingSeller.verificationDocumentPath },
      data: { status: parsed.data.status, verifiedAt: parsed.data.status === "APPROVED" ? new Date() : null, verificationDocumentPath: null },
    });
    if (!changed.count) return null;
    const seller = await tx.seller.findUniqueOrThrow({ where: { id } });
    if (parsed.data.status === "APPROVED") {
      const owner = await tx.user.findUniqueOrThrow({ where: { id: seller.userId } });
      if (owner.role !== "VENDOR") await tx.userRoleGrant.upsert({ where: { userId_role: { userId: owner.id, role: owner.role } }, create: { userId: owner.id, role: owner.role }, update: {} });
      await tx.user.update({ where: { id: owner.id }, data: { role: "VENDOR" } });
    }
    await tx.auditLog.create({ data: { actorId: actor.id, action: `SELLER_${parsed.data.status}`, entity: "Seller", entityId: id, metadata: { reason: parsed.data.reason } } });
    return seller;
  }, SELLER_WORKFLOW_TRANSACTION_OPTIONS);
  return result ? NextResponse.json({ seller: result }) : NextResponse.json({ error: "Pending seller application not found" }, { status: 404 });
}
