import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import type { Role, User } from "@prisma/client";
import { isLocalDemoMode, isLoopbackHost, LOCAL_DEMO_COOKIE, verifyLocalDemoSession } from "@/lib/local-demo-auth";
import { isAdminWorkspaceRole, isPrimaryAdmin } from "@/lib/roles";

export async function supabaseServerClient() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("AUTH_NOT_CONFIGURED");
  const jar = await cookies();
  const setAll: SetAllCookies = (values) => { try { values.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch { /* Server components cannot write refreshed cookies; route handlers can. */ } };
  return createServerClient(url, key, { cookies: { getAll: () => jar.getAll(), setAll } });
}

export async function currentUser(): Promise<User | null> {
  if (isLocalDemoMode()) {
    const requestHeaders = await headers();
    if (!isLoopbackHost(requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"))) return null;
    const jar = await cookies();
    const userId = verifyLocalDemoSession(jar.get(LOCAL_DEMO_COOKIE)?.value);
    if (!userId) return null;
    const user = await db.user.findUnique({ where: { id: userId } });
    return user?.active ? user : null;
  }
  let supabase;
  try { supabase = await supabaseServerClient(); } catch { return null; }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  return db.user.findUnique({ where: { authId: user.id } });
}

export async function requireRole(roles: Role[]) {
  const user = await currentUser();
  if (!user || !user.active) throw new Error("FORBIDDEN");
  if (roles.some(isAdminWorkspaceRole)) {
    if (isPrimaryAdmin(user)) return user;
    throw new Error("FORBIDDEN");
  }
  if (!roles.includes(user.role)) {
    const grantableRoles = roles.filter(role => role !== "ADMIN" && role !== "SUPER_ADMIN");
    const grant = grantableRoles.length
      ? await db.userRoleGrant.findFirst({ where: { userId: user.id, role: { in: grantableRoles } }, select: { id: true } })
      : null;
    if (!grant) throw new Error("FORBIDDEN");
  }
  return user;
}

export async function requireMasterAdmin() {
  const user = await currentUser();
  if (!user || !user.active || !isPrimaryAdmin(user)) throw new Error("FORBIDDEN");
  return user;
}
