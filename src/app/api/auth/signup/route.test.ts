import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  supabaseServerClient: vi.fn(),
  transaction: vi.fn(),
  ensureSellerApplication: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ supabaseServerClient: mocks.supabaseServerClient }));
vi.mock("@/lib/db", () => ({ db: { $transaction: mocks.transaction } }));
vi.mock("@/lib/seller-applications", () => ({
  ensureSellerApplication: mocks.ensureSellerApplication,
  SELLER_WORKFLOW_TRANSACTION_OPTIONS: { maxWait: 10_000, timeout: 15_000 },
}));
vi.mock("@/lib/local-demo-auth", () => ({
  isLocalDemoMode: () => false,
  isLoopbackHost: () => false,
  setLocalDemoPassword: vi.fn(),
}));

import { POST } from "./route";

function requestSignup(accountType = "VENDOR") {
  return new Request("https://example.test/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Test Farmer",
      email: "farmer@example.test",
      password: "FarmPassword123",
      accountType,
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
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.test");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    mocks.supabaseServerClient.mockResolvedValue(supabase);
    mocks.transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
    mocks.ensureSellerApplication.mockResolvedValue({ id: "seller-profile", status: "PENDING" });
  });

  it("lets an existing seller applicant continue without requiring email verification", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "user_already_exists", status: 422 },
    });
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: { id: "auth-user" } },
      error: null,
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.redirect).toBe("/account");
    expect(result.message).toContain("seller application is ready");
    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "farmer@example.test",
      password: "FarmPassword123",
    });
    expect(tx.user.upsert).toHaveBeenCalled();
    expect(mocks.ensureSellerApplication).toHaveBeenCalledWith(tx, expect.objectContaining({ id: "local-user" }));
  });

  it("does not provision an existing account when its password is incorrect", async () => {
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
    expect(result.error).toContain("already has an account");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("asks an existing unconfirmed seller applicant to confirm their email", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "user_already_exists", status: 422 },
    });
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: "email_not_confirmed", status: 400 },
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(409);
    expect(result.error).toContain("confirm your email");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("provisions the seller application and asks the user to confirm when signup has no session", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: { id: "auth-user" }, session: null },
      error: null,
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(202);
    expect(result.message).toContain("confirm your address");
    expect(result.message).toContain("pending seller application");
    expect(tx.user.upsert).toHaveBeenCalled();
    expect(mocks.ensureSellerApplication).toHaveBeenCalledWith(tx, expect.objectContaining({ id: "local-user" }));
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { maxWait: 10_000, timeout: 15_000 });
    expect(supabase.auth.signUp).toHaveBeenCalledWith(expect.objectContaining({
      options: expect.objectContaining({ emailRedirectTo: "https://example.test/auth/callback?next=/account" }),
    }));
  });

  it("creates a customer profile and asks for email confirmation when signup has no session", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: { id: "auth-customer" }, session: null },
      error: null,
    });

    const response = await POST(requestSignup("CUSTOMER"));
    const result = await response.json();

    expect(response.status).toBe(202);
    expect(result.message).toContain("confirm your address");
    expect(mocks.ensureSellerApplication).not.toHaveBeenCalled();
    expect(tx.user.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { authId: "auth-customer" },
    }));
  });

  it("creates a pending seller application for a new seller signup", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: { id: "auth-user" }, session: { access_token: "session-token" } },
      error: null,
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(201);
    expect(result.message).toContain("pending seller application");
    expect(result.redirect).toBe("/account");
    expect(tx.user.upsert).toHaveBeenCalledWith({
      where: { authId: "auth-user" },
      create: {
        authId: "auth-user",
        email: "farmer@example.test",
        name: "Test Farmer",
        phone: null,
      },
      update: { name: "Test Farmer", phone: null },
    });
    expect(mocks.ensureSellerApplication).toHaveBeenCalledWith(tx, expect.objectContaining({ id: "local-user" }));
  });

  it("creates and signs in a customer when email confirmation is disabled", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: { id: "auth-customer" }, session: { access_token: "session-token" } },
      error: null,
    });

    const response = await POST(requestSignup("CUSTOMER"));
    const result = await response.json();

    expect(response.status).toBe(201);
    expect(result.redirect).toBe("/account");
    expect(result.message).toContain("signed in");
    expect(mocks.ensureSellerApplication).not.toHaveBeenCalled();
    expect(tx.user.upsert).toHaveBeenCalledWith({
      where: { authId: "auth-customer" },
      create: {
        authId: "auth-customer",
        email: "farmer@example.test",
        name: "Test Farmer",
        phone: null,
      },
      update: { name: "Test Farmer", phone: null },
    });
  });
});
