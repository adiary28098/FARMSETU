import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { SELLER_VERIFICATION_BUCKET, sellerVerificationStorage } from "@/lib/seller-verification";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRole(["ADMIN", "SUPER_ADMIN", "SELLER_VERIFICATION"]);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Seller verification access required." }, { status: 403 });
  }

  const { id } = await params;
  const seller = await db.seller.findUnique({ where: { id }, select: { verificationDocumentPath: true } });
  if (!seller?.verificationDocumentPath) return NextResponse.json({ error: "Verification proof is not available." }, { status: 404 });

  try {
    const { data, error } = await sellerVerificationStorage()
      .storage.from(SELLER_VERIFICATION_BUCKET)
      .createSignedUrl(seller.verificationDocumentPath, 60);
    if (error || !data?.signedUrl) {
      if (error) console.error("Could not create seller verification preview link", error);
      return NextResponse.json({ error: "Could not create a secure proof preview. Try again later." }, { status: 503 });
    }
    return NextResponse.redirect(data.signedUrl);
  } catch (error) {
    if (error instanceof Error && error.message === "SELLER_VERIFICATION_STORAGE_NOT_CONFIGURED") {
      return NextResponse.json({ error: "Private seller verification storage is not configured." }, { status: 503 });
    }
    throw error;
  }
}
