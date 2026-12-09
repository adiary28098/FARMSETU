import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  sellerFindUnique: vi.fn(),
  categoryFindUnique: vi.fn(),
  productCreate: vi.fn(),
  storageUpload: vi.fn(),
  getPublicUrl: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/lib/db", () => ({
  db: {
    seller: { findUnique: mocks.sellerFindUnique },
    category: { findUnique: mocks.categoryFindUnique },
    product: { create: mocks.productCreate },
  },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        upload: mocks.storageUpload,
        getPublicUrl: mocks.getPublicUrl,
        remove: vi.fn(),
      }),
    },
  }),
}));

import { POST } from "./route";

describe("vendor product creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "server-secret");
    mocks.requireRole.mockResolvedValue({ id: "vendor-user" });
    mocks.sellerFindUnique.mockResolvedValue({ id: "seller-1", status: "APPROVED" });
    mocks.categoryFindUnique.mockResolvedValue({ id: "category-1", active: true });
    mocks.productCreate.mockResolvedValue({ id: "product-1" });
    mocks.storageUpload.mockResolvedValue({ error: null });
    mocks.getPublicUrl.mockReturnValue({ data: { publicUrl: "https://project.supabase.co/products/carrot.jpg" } });
  });

  it("accepts an uploaded photo when the optional image URL field is empty", async () => {
    const form = new FormData();
    form.set("name", "Fresh Carrots");
    form.set("slug", "fresh-carrots");
    form.set("categoryId", "category-1");
    form.set("description", "Freshly harvested carrots from the farm.");
    form.set("unit", "kg");
    form.set("pricePaise", "12000");
    form.set("stock", "10");
    form.set("imageUrl", "");
    form.set("image", new File([new Uint8Array([0xff, 0xd8, 0xff])], "carrots.jpg", { type: "image/jpeg" }));

    const response = await POST(new Request("https://example.test/api/vendor/products", {
      method: "POST",
      body: form,
    }));

    expect(response.status).toBe(201);
    expect(mocks.storageUpload).toHaveBeenCalledOnce();
    expect(mocks.productCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        imageUrl: "https://project.supabase.co/products/carrot.jpg",
        status: "PENDING",
        sellerId: "seller-1",
      }),
    });
  });

  it("allows a product listing without a photo", async () => {
    const response = await POST(new Request("https://example.test/api/vendor/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Fresh Carrots",
        slug: "fresh-carrots",
        categoryId: "category-1",
        description: "Freshly harvested carrots from the farm.",
        unit: "kg",
        pricePaise: 12000,
        stock: 10,
      }),
    }));

    expect(response.status).toBe(201);
    expect(mocks.productCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ sellerId: "seller-1", status: "PENDING" }),
    });
  });
});
