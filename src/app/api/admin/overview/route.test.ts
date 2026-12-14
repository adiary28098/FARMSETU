import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  orderCount: vi.fn(),
  orderAggregate: vi.fn(),
  userCount: vi.fn(),
  sellerCount: vi.fn(),
  sellerFindMany: vi.fn(),
  productCount: vi.fn(),
  productFindMany: vi.fn(),
  ledgerAggregate: vi.fn(),
  settingFindMany: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/lib/db", () => ({
  db: {
    order: { count: mocks.orderCount, aggregate: mocks.orderAggregate },
    user: { count: mocks.userCount },
    seller: { count: mocks.sellerCount, findMany: mocks.sellerFindMany },
    product: { count: mocks.productCount, findMany: mocks.productFindMany },
    ledgerEntry: { aggregate: mocks.ledgerAggregate },
    platformConfig: { findMany: mocks.settingFindMany },
  },
}));

import { GET } from "./route";

describe("admin overview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireRole.mockResolvedValue({ id: "admin-1" });
    mocks.orderCount.mockResolvedValue(4);
    mocks.orderAggregate.mockResolvedValue({ _sum: { totalPaise: 0 } });
    mocks.userCount.mockResolvedValue(3);
    mocks.sellerCount.mockResolvedValue(4);
    mocks.productCount.mockResolvedValue(2);
    mocks.ledgerAggregate.mockResolvedValue({ _sum: { amountPaise: 0 } });
    mocks.sellerFindMany
      .mockResolvedValueOnce([
        { id: "seller-1", status: "APPROVED", verificationDocumentPath: null },
        { id: "seller-2", status: "PENDING", verificationDocumentPath: "private/proof.pdf" },
      ])
      .mockResolvedValueOnce([{ id: "seller-1", storeName: "Green Farm" }]);
    mocks.productFindMany.mockResolvedValue([{ id: "product-1", name: "Tomatoes" }]);
    mocks.settingFindMany.mockResolvedValue([]);
  });

  it("loads seller statuses, moderation submissions, settings, and metrics together without caching", async () => {
    const response = await GET();
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(result.sellers.map((seller: { status: string }) => seller.status)).toEqual(["APPROVED", "PENDING"]);
    expect(result.sellers[0]).not.toHaveProperty("verificationDocumentPath");
    expect(result.sellers[1].hasVerificationDocument).toBe(true);
    expect(result.products).toEqual([{ id: "product-1", name: "Tomatoes" }]);
    expect(result.approvedSellers).toEqual([{ id: "seller-1", storeName: "Green Farm" }]);
    expect(result.metrics.orders).toBe(4);
    expect(result.settings.commissionBps).toBe(1_000);
  });

  it("rejects users without administrator access before querying the database", async () => {
    mocks.requireRole.mockRejectedValue(new Error("FORBIDDEN"));

    const response = await GET();

    expect(response.status).toBe(403);
    expect(mocks.sellerFindMany).not.toHaveBeenCalled();
  });

  it("returns a retryable service error when the database is unavailable", async () => {
    mocks.sellerCount.mockRejectedValue(new Error("database offline"));

    const response = await GET();
    const result = await response.json();

    expect(response.status).toBe(503);
    expect(result.error).toContain("temporarily unavailable");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});
