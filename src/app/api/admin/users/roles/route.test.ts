import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireMasterAdmin: vi.fn(),
  findMany: vi.fn(),
  findUnique: vi.fn(),
  transaction: vi.fn(),
  inviteUserByEmail: vi.fn(),
  deleteUser: vi.fn(),
  userCreate: vi.fn(),
  grantCreate: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireMasterAdmin: mocks.requireMasterAdmin }));
vi.mock("@/lib/auth-redirect", () => ({ authRedirectUrl: vi.fn(() => "https://example.test/auth/callback?next=/account/password") }));
vi.mock("@/lib/db", () => ({
  db: {
    user: { findMany: mocks.findMany, findUnique: mocks.findUnique },
    userRoleGrant: { findUnique: vi.fn() },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: { admin: { inviteUserByEmail: mocks.inviteUserByEmail, deleteUser: mocks.deleteUser } },
  })),
}));

import { POST } from "./route";

const owner = { id: "owner-1", role: "ADMIN" };

function requestWith(body: unknown) {
  return new Request("https://example.test/api/admin/users/roles", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("staff account management", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "server-only-secret");
    mocks.requireMasterAdmin.mockResolvedValue(owner);
    mocks.findUnique.mockResolvedValue(null);
    mocks.inviteUserByEmail.mockResolvedValue({
      data: { user: { id: "auth-staff-1" } },
      error: null,
    });
    mocks.userCreate.mockResolvedValue({ id: "staff-1", email: "worker@example.test" });
    mocks.transaction.mockImplementation((callback: (tx: object) => unknown) => callback({
      user: { create: mocks.userCreate },
      userRoleGrant: { create: mocks.grantCreate },
      auditLog: { create: mocks.auditCreate },
    }));
  });

  afterEach(() => vi.unstubAllEnvs());

  it("invites a new staff account and saves its scoped role", async () => {
    const response = await POST(requestWith({
      name: "KhetBazar Staff",
      email: "Worker@Example.test",
      role: "FINANCE_ADMIN",
    }));
    const result = await response.json();

    expect(response.status).toBe(201);
    expect(result.message).toContain("Invitation sent");
    expect(mocks.inviteUserByEmail).toHaveBeenCalledWith("worker@example.test", expect.objectContaining({
      data: { name: "KhetBazar Staff" },
      redirectTo: "https://example.test/auth/callback?next=/account/password",
    }));
    expect(mocks.userCreate).toHaveBeenCalledWith({
      data: { authId: "auth-staff-1", email: "worker@example.test", name: "KhetBazar Staff", role: "STAFF" },
    });
    expect(mocks.grantCreate).toHaveBeenCalledWith({
      data: { userId: "staff-1", role: "FINANCE_ADMIN" },
    });
    expect(mocks.auditCreate).toHaveBeenCalled();
  });

  it("rejects attempts to grant the owner role to staff", async () => {
    const response = await POST(requestWith({
      name: "Another Admin",
      email: "worker@example.test",
      role: "ADMIN",
    }));

    expect(response.status).toBe(400);
    expect(mocks.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("adds a permission to an existing account without sending a duplicate invite", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "customer-1",
      email: "worker@example.test",
      role: "CUSTOMER",
      active: true,
      authId: "auth-customer-1",
    });

    const response = await POST(requestWith({
      name: "Existing Customer",
      email: "worker@example.test",
      role: "OPERATIONS_ADMIN",
    }));

    expect(response.status).toBe(201);
    expect(mocks.inviteUserByEmail).not.toHaveBeenCalled();
    expect(mocks.grantCreate).toHaveBeenCalledWith({
      data: { userId: "customer-1", role: "OPERATIONS_ADMIN" },
    });
  });
});
