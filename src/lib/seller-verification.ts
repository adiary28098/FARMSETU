import { createClient } from "@supabase/supabase-js";

export const SELLER_VERIFICATION_BUCKET = "khetbazaar-seller-verification";
export const SELLER_VERIFICATION_MAX_BYTES = 5 * 1024 * 1024;
export const SELLER_VERIFICATION_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

export type SellerProofFormat = {
  extension: "pdf" | "jpg" | "png" | "webp";
  contentType: typeof SELLER_VERIFICATION_MIME_TYPES[number];
};

export function detectSellerProofFormat(bytes: Uint8Array, contentType: string): SellerProofFormat | null {
  if (bytes.length === 0 || bytes.length > SELLER_VERIFICATION_MAX_BYTES) return null;
  if (contentType === "application/pdf" && bytes.length >= 5
    && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") {
    return { extension: "pdf", contentType };
  }
  if (contentType === "image/jpeg" && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { extension: "jpg", contentType };
  }
  if (contentType === "image/png" && bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return { extension: "png", contentType };
  }
  if (contentType === "image/webp" && bytes.length >= 12
    && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
    && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") {
    return { extension: "webp", contentType };
  }
  return null;
}

export function sellerVerificationStorage() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) throw new Error("SELLER_VERIFICATION_STORAGE_NOT_CONFIGURED");
  return createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
}
