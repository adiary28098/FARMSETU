import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  categoryFindUnique: vi.fn(),
  sellerFindUnique: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/lib/db", () => ({
  db: {
    category: { findUnique: mocks.categoryFindUnique },
    seller: { findUnique: mocks.sellerFindUnique },
    $transaction: mocks.transaction,
  },
}));

import { POST } from "./route";

const actor = { id: "admin-1" };
const tx = {
  product: { create: vi.fn() },
  auditLog: { create: vi.fn() },
};

function productRequest(imageUrl?: string) {
  return new Request("https://example.test/api/admin/products", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sellerId: "seller-1",
      name: "Fresh Carrots",
      slug: "fresh-carrots",
      categoryId: "category-1",
      description: "Freshly harvested carrots from the farm.",
      unit: "kg",
      pricePaise: 12000,
      stock: 10,
      ...(imageUrl ? { imageUrl } : {}),
    }),
  });
}

describe("admin product creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireRole.mockResolvedValue(actor);
    mocks.categoryFindUnique.mockResolvedValue({ id: "category-1", active: true });
    mocks.sellerFindUnique.mockResolvedValue({ id: "seller-1", status: "APPROVED" });
    tx.product.create.mockResolvedValue({ id: "product-1", status: "APPROVED" });
    tx.auditLog.create.mockResolvedValue({});
    mocks.transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
  });

  it("publishes a photographed product for an approved seller and records the action", async () => {
    const response = await POST(productRequest("https://images.example.test/carrots.jpg"));
    const result = await response.json();

    expect(response.status).toBe(201);
    expect(result.product.status).toBe("APPROVED");
    expect(tx.product.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sellerId: "seller-1",
        imageUrl: "https://images.example.test/carrots.jpg",
        status: "APPROVED",
      }),
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: actor.id,
        action: "ADMIN_PRODUCT_CREATED",
        entityId: "product-1",
      }),
    });
  });

  it("publishes a product without a photo using the storefront fallback image", async () => {
    const response = await POST(productRequest());

    expect(response.status).toBe(201);
    expect(tx.product.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ sellerId: "seller-1", status: "APPROVED" }),
    });
  });

  it("rejects users without product administration access", async () => {
    mocks.requireRole.mockRejectedValue(new Error("FORBIDDEN"));

    const response = await POST(productRequest("https://images.example.test/carrots.jpg"));

    expect(response.status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
