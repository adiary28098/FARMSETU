import { describe, expect, it } from "vitest";
import { detectSellerProofFormat, SELLER_VERIFICATION_MAX_BYTES } from "./seller-verification";
import { createSellerSlug, sellerWebsiteSchema } from "./seller-profile";

describe("detectSellerProofFormat", () => {
  it("accepts supported document signatures, not just client-provided MIME types", () => {
    expect(detectSellerProofFormat(new TextEncoder().encode("%PDF-1.7"), "application/pdf")?.extension).toBe("pdf");
    expect(detectSellerProofFormat(new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg")?.extension).toBe("jpg");
    expect(detectSellerProofFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png")?.extension).toBe("png");
  });

  describe("seller profile helpers", () => {
    it("generates a safe store slug and limits websites to HTTP(S)", () => {
      const slug = createSellerSlug("Mānsūn Farm & Produce", "clx123abc");
      expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(sellerWebsiteSchema.safeParse("https://example.com").success).toBe(true);
      expect(sellerWebsiteSchema.safeParse("javascript:alert(1)").success).toBe(false);
    });
  });

  it("rejects a mismatched signature, empty files, and oversized uploads", () => {
    expect(detectSellerProofFormat(new TextEncoder().encode("not a PDF"), "application/pdf")).toBeNull();
    expect(detectSellerProofFormat(new Uint8Array(), "image/png")).toBeNull();
    expect(detectSellerProofFormat(new Uint8Array(SELLER_VERIFICATION_MAX_BYTES + 1), "image/png")).toBeNull();
  });
});
