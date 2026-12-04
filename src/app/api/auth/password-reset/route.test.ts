import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  supabaseServerClient: vi.fn(),
  resetPasswordForEmail: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ supabaseServerClient: mocks.supabaseServerClient }));
vi.mock("@/lib/local-demo-auth", () => ({ isLocalDemoMode: () => false }));

import { POST } from "./route";

const supabase = { auth: { resetPasswordForEmail: mocks.resetPasswordForEmail } };

function request() {
  return new Request("http://192.168.1.25:3000/api/auth/password-reset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "  Buyer@Example.test " }),
  });
}

describe("password reset email callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    vi.stubEnv("AUTH_EMAIL_REDIRECT_URL", "");
    mocks.supabaseServerClient.mockResolvedValue(supabase);
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
  });

  it("uses the reachable request origin and normalized email", async () => {
    const response = await POST(request());
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.message).toContain("reset link");
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("buyer@example.test", {
      redirectTo: "http://192.168.1.25:3000/auth/callback?next=/account/password",
    });
  });

  it("reports provider errors instead of claiming the email was sent", async () => {
    mocks.resetPasswordForEmail.mockResolvedValue({
      error: { code: "over_email_send_rate_limit", status: 429 },
    });

    const response = await POST(request());
    const result = await response.json();

    expect(response.status).toBe(503);
    expect(result.error).toContain("Could not send");
  });
});
