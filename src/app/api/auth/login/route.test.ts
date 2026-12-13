import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  supabaseServerClient: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  sellerFindUnique: vi.fn(),
  transaction: vi.fn(),
  ensureSellerApplication: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ supabaseServerClient: mocks.supabaseServerClient }));
vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: mocks.findUnique },
    userRoleGrant: { findMany: mocks.findMany },
    seller: { findUnique: mocks.sellerFindUnique },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/seller-applications", () => ({
  ensureSellerApplication: mocks.ensureSellerApplication,
  SELLER_WORKFLOW_TRANSACTION_OPTIONS: { maxWait: 10_000, timeout: 15_000 },
}));
vi.mock("@/lib/local-demo-auth", () => ({
  isLocalDemoMode: () => false,
  isLoopbackHost: () => false,
  createLocalDemoSession: vi.fn(),
  LOCAL_DEMO_COOKIE: "local-demo",
  verifyLocalDemoPassword: vi.fn(),
}));

import { POST } from "./route";

const user = { id: "customer-1", name: "Test Customer", role: "CUSTOMER", active: true };
const supabase = {
  auth: {
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
  },
};

function requestLogin(accountType = "CUSTOMER") {
  return new Request("https://example.test/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "  Customer@Example.test ",
      password: "CustomerPassword123",
      accountType,
    }),
  });
}

describe("login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.supabaseServerClient.mockResolvedValue(supabase);
    mocks.findUnique.mockResolvedValue(user);
    mocks.findMany.mockResolvedValue([]);
    mocks.sellerFindUnique.mockResolvedValue(null);
    mocks.transaction.mockImplementation((callback: (client: object) => unknown) => callback({}));
    mocks.ensureSellerApplication.mockResolvedValue({ id: "seller-1", status: "PENDING" });
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: { id: "auth-customer", email_confirmed_at: "2026-01-01" } },
      error: null,
    });
  });

  it("normalizes the email and redirects customers to their account", async () => {
    const response = await POST(requestLogin());
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.redirect).toBe("/account");
    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "customer@example.test",
      password: "CustomerPassword123",
    });
  });

  it("asks unconfirmed users to verify their email before signing in", async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: "email_not_confirmed" },
    });

    const response = await POST(requestLogin());
    const result = await response.json();

    expect(response.status).toBe(401);
    expect(result.error).toContain("Confirm your email");
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });

  it("does not require Supabase's email-confirmed claim after login", async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: { id: "auth-customer" } },
      error: null,
    });

    const response = await POST(requestLogin());
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.redirect).toBe("/account");
  });

  it("creates a pending seller application when a customer opens the seller workspace", async () => {
    mocks.findMany.mockResolvedValue([{ role: "VENDOR" }]);
    const response = await POST(requestLogin("VENDOR"));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.redirect).toBe("/account");
    expect(result.message).toContain("pending seller application");
    expect(mocks.ensureSellerApplication).toHaveBeenCalled();
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { maxWait: 10_000, timeout: 15_000 });
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it("allows applicants into the seller workspace while admin review is pending", async () => {
    mocks.findMany.mockResolvedValue([{ role: "VENDOR" }]);
    mocks.sellerFindUnique.mockResolvedValue({ id: "seller-1", status: "PENDING" });

    const response = await POST(requestLogin("VENDOR"));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.redirect).toBe("/account");
  });

  it("allows the primary Admin account into the admin workspace", async () => {
    mocks.findUnique.mockResolvedValue({ ...user, role: "ADMIN" });

    const response = await POST(requestLogin("ADMIN"));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.redirect).toBe("/admin");
  });

  it("allows staff with a permission grant into the staff workspace", async () => {
    mocks.findMany.mockResolvedValue([{ role: "FINANCE_ADMIN" }]);

    const response = await POST(requestLogin("STAFF"));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.redirect).toBe("/admin");
  });

  it("does not allow staff permission grants to sign in as Admin", async () => {
    mocks.findMany.mockResolvedValue([{ role: "FINANCE_ADMIN" }]);

    const response = await POST(requestLogin("ADMIN"));
    const result = await response.json();

    expect(response.status).toBe(403);
    expect(result.error).toContain("does not have access");
    expect(supabase.auth.signOut).toHaveBeenCalled();
  });

  it("does not allow a staff account with no remaining permissions into the staff workspace", async () => {
    mocks.findUnique.mockResolvedValue({ ...user, role: "STAFF" });

    const response = await POST(requestLogin("STAFF"));

    expect(response.status).toBe(403);
  });
});
