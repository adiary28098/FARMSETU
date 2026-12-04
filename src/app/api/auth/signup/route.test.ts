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
      resend: vi.fn(),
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
  });

  it("lets a verified existing seller applicant continue to the later application step", async () => {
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
    expect(result.redirect).toBe("/sell");
    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "farmer@example.test",
      password: "FarmPassword123",
    });
    expect(tx.user.upsert).toHaveBeenCalled();
    expect(tx.seller.create).not.toHaveBeenCalled();
    expect(tx.userRoleGrant.upsert).not.toHaveBeenCalled();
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

  it("resends confirmation and waits before provisioning an unconfirmed existing account", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "farmsetu-kappa.vercel.app");
    supabase.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "user_already_exists", status: 422 },
    });
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: "email_not_confirmed", status: 400 },
    });
    supabase.auth.resend.mockResolvedValue({ error: null });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.message).toContain("confirmation email was sent");
    expect(supabase.auth.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "farmer@example.test",
      options: { emailRedirectTo: "https://farmsetu-kappa.vercel.app/auth/callback" },
    });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("shows the email limit when resending a confirmation is rate-limited", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "user_already_exists", status: 422 },
    });
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: "email_not_confirmed", status: 400 },
    });
    supabase.auth.resend.mockResolvedValue({
      error: { code: "over_email_send_rate_limit", status: 429 },
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(429);
    expect(result.error).toContain("2 emails per hour");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("resends confirmation for an unconfirmed customer account too", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "user_already_exists", status: 422 },
    });
    supabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: "email_not_confirmed", status: 400 },
    });
    supabase.auth.resend.mockResolvedValue({ error: null });

    const response = await POST(requestSignup("CUSTOMER"));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.message).toContain("sign in");
    expect(supabase.auth.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "farmer@example.test",
      options: { emailRedirectTo: "https://example.test/auth/callback" },
    });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("explains Supabase's built-in email sending limit", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "over_email_send_rate_limit", status: 429 },
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(429);
    expect(result.error).toContain("2 emails per hour");
    expect(result.error).toContain("custom SMTP");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("explains when Supabase blocks the deployed confirmation callback", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "redirect_to_not_allowed", status: 400 },
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(503);
    expect(result.error).toContain("https://example.test/auth/callback");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("creates only the basic customer row for a new seller signup", async () => {
    supabase.auth.signUp.mockResolvedValue({
      data: { user: { id: "auth-user" } },
      error: null,
    });

    const response = await POST(requestSignup());
    const result = await response.json();

    expect(response.status).toBe(201);
    expect(result.message).toContain("submit your seller application");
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
    expect(tx.seller.create).not.toHaveBeenCalled();
    expect(tx.userRoleGrant.upsert).not.toHaveBeenCalled();
  });
});
