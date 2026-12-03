import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  supabaseServerClient: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ supabaseServerClient: mocks.supabaseServerClient }));
vi.mock("@/lib/db", () => ({ db: { $transaction: mocks.transaction } }));
vi.mock("@/lib/local-demo-auth", () => ({
  isLocalDemoMode: () => false,
  isLoopbackHost: () => false,
  setLocalDemoPassword: vi.fn(),
}));

import { POST } from "./route";

function requestSignup() {
  return new Request("https://example.test/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Test Farmer",
      email: "farmer@example.test",
      password: "FarmPassword123",
      accountType: "VENDOR",
    }),
  });
}

describe("seller signup recovery", () => {
  const tx = {
    user: { upsert: vi.fn().mockResolvedValue({ id: "local-user" }) },
    seller: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "seller-profile" }),
    },
    userRoleGrant: { upsert: vi.fn().mockResolvedValue({}) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  const supabase = {
    auth: {
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.supabaseServerClient.mockResolvedValue(supabase);
    mocks.transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
  });

  it("completes seller setup after a duplicate signup when the password verifies an existing account", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "user_already_exists", status: 422 },
    });
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: { id: "auth-user", email_confirmed_at: "2026-01-01" } },
      error: null,
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.redirect).toBe("/vendor");
    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "farmer@example.test",
      password: "FarmPassword123",
    });
    expect(tx.seller.create).toHaveBeenCalled();
    expect(tx.userRoleGrant.upsert).toHaveBeenCalled();
  });

  it("does not provision an account when the existing account cannot be verified", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "user_already_exists", status: 422 },
    });
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: "invalid_credentials", status: 400 },
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(409);
    expect(result.error).toContain("confirm your email");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
