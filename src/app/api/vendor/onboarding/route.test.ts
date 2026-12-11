import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  transaction: vi.fn(),
  sellerFindUnique: vi.fn(),
  sellerUpdate: vi.fn(),
  sellerCreate: vi.fn(),
  roleGrantUpsert: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/lib/db", () => ({ db: { $transaction: mocks.transaction } }));

import { POST } from "./route";

const user = { id: "user-1", name: "Farmer Name" };
const tx = {
  seller: {
    findUnique: mocks.sellerFindUnique,
    update: mocks.sellerUpdate,
    create: mocks.sellerCreate,
  },
  userRoleGrant: { upsert: mocks.roleGrantUpsert },
  auditLog: { create: mocks.auditCreate },
};

function request() {
  return new Request("https://example.test/api/vendor/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      storeName: "Green Valley Farm",
      slug: "green-valley-farm",
      description: "Fresh produce from our family farm.",
      website: "",
    }),
  });
}

describe("seller onboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireRole.mockResolvedValue(user);
    mocks.transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
    mocks.sellerFindUnique.mockResolvedValue({ id: "seller-1", status: "PENDING" });
    mocks.sellerUpdate.mockResolvedValue({ id: "seller-1", status: "PENDING" });
    mocks.sellerCreate.mockResolvedValue({ id: "seller-1", status: "PENDING" });
    mocks.roleGrantUpsert.mockResolvedValue({});
    mocks.auditCreate.mockResolvedValue({});
  });

  it("updates the pending application created during seller signup", async () => {
    const response = await POST(request());
    const result = await response.json();

    expect(response.status).toBe(201);
    expect(result.seller.id).toBe("seller-1");
    expect(mocks.sellerUpdate).toHaveBeenCalledWith({
      where: { id: "seller-1" },
      data: expect.objectContaining({
        storeName: "Green Valley Farm",
        slug: "green-valley-farm",
        status: "PENDING",
      }),
    });
    expect(mocks.sellerCreate).not.toHaveBeenCalled();
    expect(mocks.auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "SELLER_APPLICATION_UPDATED" }),
    });
  });

  it("prevents resubmission of an already approved application", async () => {
    mocks.sellerFindUnique.mockResolvedValue({ id: "seller-1", status: "APPROVED" });

    const response = await POST(request());

    expect(response.status).toBe(409);
    expect(mocks.sellerUpdate).not.toHaveBeenCalled();
    expect(mocks.sellerCreate).not.toHaveBeenCalled();
  });
});
