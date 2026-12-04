import { beforeEach, describe, expect, it, vi } from "vitest";
import { authRedirectUrl } from "./auth-redirect";

describe("authentication email redirects", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("AUTH_EMAIL_REDIRECT_URL", "");
  });

  it("uses a LAN origin for requests made through that origin when app config is localhost", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");

    expect(authRedirectUrl(
      new Request("http://192.168.1.25:3000/api/auth/signup"),
      "/auth/callback",
    )).toBe("http://192.168.1.25:3000/auth/callback");
  });

  it("uses an explicit email redirect origin when signup was opened on localhost", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    vi.stubEnv("AUTH_EMAIL_REDIRECT_URL", "http://192.168.1.25:3000");

    expect(authRedirectUrl(
      new Request("http://localhost:3000/api/auth/signup"),
      "/auth/callback?next=/account/password",
    )).toBe("http://192.168.1.25:3000/auth/callback?next=/account/password");
  });

  it("keeps the production Vercel origin ahead of local overrides", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "farmsetu.example");
    vi.stubEnv("AUTH_EMAIL_REDIRECT_URL", "http://192.168.1.25:3000");

    expect(authRedirectUrl(
      new Request("http://localhost:3000/api/auth/signup"),
      "/auth/callback",
    )).toBe("https://farmsetu.example/auth/callback");
  });
});
