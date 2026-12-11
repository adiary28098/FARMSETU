import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sellerFindUnique: vi.fn(),
  sellerUpsert: vi.fn(),
  roleGrantUpsert: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("@/lib/seller-profile", () => ({
  createSellerSlug: vi.fn(() => "test-farmer-farm-user123"),
}));

import { ensureSellerApplication } from "./seller-applications";

const tx = {
  seller: { findUnique: mocks.sellerFindUnique, upsert: mocks.sellerUpsert },
  userRoleGrant: { upsert: mocks.roleGrantUpsert },
  auditLog: { create: mocks.auditCreate },
} as never;

describe("ensureSellerApplication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sellerFindUnique.mockResolvedValue(null);
    mocks.sellerUpsert.mockResolvedValue({ id: "seller-1", status: "PENDING" });
    mocks.roleGrantUpsert.mockResolvedValue({});
    mocks.auditCreate.mockResolvedValue({});
  });

  it("creates a pending seller application, grants seller workspace access, and audits it", async () => {
    const seller = await ensureSellerApplication(tx, { id: "user-123", name: "Test Farmer" });

    expect(seller).toEqual({ id: "seller-1", status: "PENDING" });
    expect(mocks.sellerUpsert).toHaveBeenCalledWith({
      where: { userId: "user-123" },
      create: {
        userId: "user-123",
        storeName: "Test Farmer Farm",
        slug: "test-farmer-farm-user123",
        status: "PENDING",
      },
      update: {},
    });
    expect(mocks.roleGrantUpsert).toHaveBeenCalledWith({
      where: { userId_role: { userId: "user-123", role: "VENDOR" } },
      create: { userId: "user-123", role: "VENDOR" },
      update: {},
    });
    expect(mocks.auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "SELLER_APPLICATION_SUBMITTED",
        entityId: "seller-1",
      }),
    });
  });

  it("reuses existing seller applications without creating duplicate submissions", async () => {
    mocks.sellerFindUnique.mockResolvedValue({ id: "seller-existing" });
    mocks.sellerUpsert.mockResolvedValue({ id: "seller-existing", status: "PENDING" });

    await ensureSellerApplication(tx, { id: "user-123", name: "Test Farmer" });

    expect(mocks.sellerUpsert).toHaveBeenCalledOnce();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
    expect(mocks.roleGrantUpsert).toHaveBeenCalledOnce();
  });
});
