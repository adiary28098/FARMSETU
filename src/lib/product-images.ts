export const PRODUCT_IMAGE_BUCKET = "farmsetu-products";
export const PRODUCT_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const PRODUCT_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type ProductImageFormat = {
  extension: "jpg" | "png" | "webp";
  contentType: typeof PRODUCT_IMAGE_MIME_TYPES[number];
};

export function detectProductImageFormat(bytes: Uint8Array, contentType: string): ProductImageFormat | null {
  if (bytes.length === 0 || bytes.length > PRODUCT_IMAGE_MAX_BYTES) return null;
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
