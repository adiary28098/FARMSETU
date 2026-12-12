import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { SELLER_WORKFLOW_TRANSACTION_OPTIONS } from "@/lib/seller-applications";
import {
  detectSellerProofFormat,
  SELLER_VERIFICATION_BUCKET,
  SELLER_VERIFICATION_MAX_BYTES,
  SELLER_VERIFICATION_MIME_TYPES,
  sellerVerificationStorage,
} from "@/lib/seller-verification";

export async function POST(request: Request) {
  let user;
  try {
    user = await requireRole(["CUSTOMER", "VENDOR"]);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Sign in to upload seller verification proof." }, { status: 403 });
  }

  const seller = await db.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true, verificationDocumentPath: true },
  });
  if (!seller) return NextResponse.json({ error: "Seller application not found." }, { status: 404 });
  if (seller.status !== "PENDING" && seller.status !== "REJECTED") {
    return NextResponse.json({ error: "Proof can only be uploaded for a pending or rejected application." }, { status: 409 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Choose a PDF, JPEG, PNG, or WebP proof document." }, { status: 400 });
  }
  const file = form.get("document");
  if (form.get("confirmUse") !== "on") {
    return NextResponse.json({ error: "Confirm that you are authorized to share this document for seller verification." }, { status: 400 });
  }
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a proof document to upload." }, { status: 400 });
  if (file.size > SELLER_VERIFICATION_MAX_BYTES) {
    return NextResponse.json({ error: "Proof document must be 5 MB or smaller." }, { status: 413 });
  }
  if (!SELLER_VERIFICATION_MIME_TYPES.some(type => type === file.type)) {
    return NextResponse.json({ error: "Use a PDF, JPEG, PNG, or WebP proof document." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = detectSellerProofFormat(bytes, file.type);
  if (!format) return NextResponse.json({ error: "The file content does not match a supported proof document." }, { status: 400 });

  let storage: ReturnType<typeof sellerVerificationStorage>;
  try {
    storage = sellerVerificationStorage();
  } catch (error) {
    if (error instanceof Error && error.message === "SELLER_VERIFICATION_STORAGE_NOT_CONFIGURED") {
      return NextResponse.json({ error: "Private seller verification storage is not configured." }, { status: 503 });
    }
    throw error;
  }
  const path = `${seller.id}/${randomUUID()}.${format.extension}`;
  const { error: uploadError } = await storage.storage.from(SELLER_VERIFICATION_BUCKET).upload(path, bytes, {
    contentType: format.contentType,
    upsert: false,
  });
  if (uploadError) {
    console.error("Seller verification document upload failed", uploadError);
    return NextResponse.json({ error: "Could not securely upload your proof. Please try again later." }, { status: 503 });
  }

  const submittedAt = new Date();
  try {
    await db.$transaction(async tx => {
      const changed = await tx.seller.updateMany({
        where: {
          id: seller.id,
          status: { in: ["PENDING", "REJECTED"] },
          verificationDocumentPath: seller.verificationDocumentPath,
        },
        data: { verificationDocumentPath: path, verificationSubmittedAt: submittedAt, status: "PENDING" },
      });
      if (!changed.count) throw new Error("SELLER_STATUS_CHANGED");
      await tx.auditLog.create({
        data: { actorId: user.id, action: "SELLER_VERIFICATION_DOCUMENT_SUBMITTED", entity: "Seller", entityId: seller.id },
      });
    }, SELLER_WORKFLOW_TRANSACTION_OPTIONS);
  } catch (error) {
    const { error: cleanupError } = await storage.storage.from(SELLER_VERIFICATION_BUCKET).remove([path]);
    if (cleanupError) {
      console.error("Could not remove unlinked seller verification upload", cleanupError);
      return NextResponse.json({ error: "The profile could not be updated and the temporary upload could not be removed. Contact support." }, { status: 503 });
    }
    if (error instanceof Error && error.message === "SELLER_STATUS_CHANGED") {
      return NextResponse.json({ error: "Seller application status changed. Refresh your account and try again." }, { status: 409 });
    }
    throw error;
  }

  if (seller.verificationDocumentPath) {
    const { error: removeError } = await storage.storage.from(SELLER_VERIFICATION_BUCKET).remove([seller.verificationDocumentPath]);
    if (removeError) {
      console.error("Could not remove replaced seller verification document", removeError);
      return NextResponse.json({ error: "Your new proof was saved, but the previous file could not be removed. Please contact support." }, { status: 503 });
    }
  }

  return NextResponse.json({ message: "Proof uploaded securely. Your seller application is pending review.", submittedAt }, { status: 201 });
}
