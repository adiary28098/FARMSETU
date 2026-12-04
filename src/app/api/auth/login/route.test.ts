import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  supabaseServerClient: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ supabaseServerClient: mocks.supabaseServerClient }));
vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: mocks.findUnique },
    userRoleGrant: { findMany: mocks.findMany },
  },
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

  it("explains how to recover an unconfirmed account", async () => {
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

  it("requires the selected workspace role", async () => {
    const response = await POST(requestLogin("VENDOR"));
    const result = await response.json();

    expect(response.status).toBe(403);
    expect(result.error).toContain("selected workspace");
    expect(supabase.auth.signOut).toHaveBeenCalled();
  });
});
