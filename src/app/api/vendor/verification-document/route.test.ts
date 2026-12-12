import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  sellerFindUnique: vi.fn(),
  transaction: vi.fn(),
  sellerUpdateMany: vi.fn(),
  auditCreate: vi.fn(),
  storageFactory: vi.fn(),
  storageFrom: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/lib/db", () => ({
  db: {
    seller: { findUnique: mocks.sellerFindUnique },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/seller-verification", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/seller-verification")>();
  return { ...actual, sellerVerificationStorage: mocks.storageFactory };
});

import { POST } from "./route";

const tx = {
  seller: { updateMany: mocks.sellerUpdateMany },
  auditLog: { create: mocks.auditCreate },
};

function request(file = new File(["%PDF-1.7\nsynthetic"], "proof.pdf", { type: "application/pdf" })) {
  const form = new FormData();
  form.set("document", file);
  form.set("confirmUse", "on");
  return new Request("https://example.test/api/vendor/verification-document", { method: "POST", body: form });
}

describe("seller verification document upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireRole.mockResolvedValue({ id: "user-1" });
    mocks.sellerFindUnique.mockResolvedValue({ id: "seller-1", status: "PENDING", verificationDocumentPath: null });
    mocks.transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
    mocks.sellerUpdateMany.mockResolvedValue({ count: 1 });
    mocks.auditCreate.mockResolvedValue({});
    mocks.upload.mockResolvedValue({ data: { path: "seller-1/proof.pdf" }, error: null });
    mocks.remove.mockResolvedValue({ data: [], error: null });
    mocks.storageFrom.mockReturnValue({ upload: mocks.upload, remove: mocks.remove });
    mocks.storageFactory.mockReturnValue({ storage: { from: mocks.storageFrom } });
  });

  it("stores proof privately and links it to the pending seller application", async () => {
    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.message).toContain("uploaded securely");
    expect(mocks.storageFrom).toHaveBeenCalledWith("khetbazaar-seller-verification");
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^seller-1\/.+\.pdf$/),
      expect.any(Uint8Array),
      { contentType: "application/pdf", upsert: false },
    );
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { maxWait: 10_000, timeout: 15_000 });
    expect(mocks.sellerUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "PENDING", verificationDocumentPath: expect.stringMatching(/^seller-1\/.+\.pdf$/) }),
    }));
    expect(mocks.auditCreate).toHaveBeenCalled();
  });

  it("rejects content with a mismatched signature before storage is called", async () => {
    const response = await POST(request(new File(["not a PDF"], "proof.pdf", { type: "application/pdf" })));

    expect(response.status).toBe(400);
    expect(mocks.storageFactory).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
