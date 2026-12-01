import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { supabaseServerClient } from "@/lib/auth";
import { createLocalDemoSession, isLocalDemoMode, isLoopbackHost, LOCAL_DEMO_COOKIE, verifyLocalDemoPassword } from "@/lib/local-demo-auth";
const credentials = z.object({ email: z.string().email().transform(value => value.toLowerCase()), password: z.string().min(1).max(128), accountType: z.enum(["CUSTOMER", "VENDOR", "DELIVERY_PARTNER", "ADMIN"]).default("CUSTOMER") });
const adminRoles = ["ADMIN", "SUPER_ADMIN", "OPERATIONS_ADMIN", "FINANCE_ADMIN", "SUPPORT_ADMIN", "MARKETING_ADMIN", "PRODUCT_MODERATOR", "SELLER_VERIFICATION", "CONTENT_MANAGER"] as const;
async function hasSelectedRole(user: { id: string; role: string }, requested: string) {
  const roles = user.role === "SUPER_ADMIN" ? ["SUPER_ADMIN"] : [user.role];
  const grants = await db.userRoleGrant.findMany({ where: { userId: user.id }, select: { role: true } });
  const effective = new Set([...roles, ...grants.map(grant => grant.role)]);
  if (requested === "ADMIN") return adminRoles.some(role => effective.has(role));
  return effective.has(requested);
}
function redirectFor(role: string) { return role === "CUSTOMER" ? "/account" : role === "VENDOR" ? "/vendor" : role === "DELIVERY_PARTNER" ? "/delivery" : "/admin"; }
export async function POST(request: Request) {
  const parsed = credentials.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email and password" }, { status: 400 });
  if (isLocalDemoMode()) {
    if (!isLoopbackHost(request.headers.get("host"))) return NextResponse.json({ error: "Local demo sign-in is available only from this computer" }, { status: 403 });
    const userId = verifyLocalDemoPassword(parsed.data.email, parsed.data.password);
    const user = userId ? await db.user.findUnique({ where: { id: userId } }) : null;
    if (!user?.active) return NextResponse.json({ error: "Email or password is incorrect, or the account is unavailable" }, { status: 401 });
    if (!await hasSelectedRole(user, parsed.data.accountType)) return NextResponse.json({ error: "This account does not have access to the selected workspace." }, { status: 403 });
    const session = createLocalDemoSession(user.id);
    const response = NextResponse.json({ user: { name: user.name, role: user.role }, demo: true, redirect: redirectFor(parsed.data.accountType) });
    response.cookies.set(LOCAL_DEMO_COOKIE, session.token, { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: session.maxAge });
    return response;
  }
  try {
    const supabase = await supabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error || !data.user?.email_confirmed_at) return NextResponse.json({ error: "Email or password is incorrect, or email verification is still pending" }, { status: 401 });
    const user = await db.user.findUnique({ where: { authId: data.user.id } });
    if (!user?.active) { await supabase.auth.signOut(); return NextResponse.json({ error: "Account is unavailable" }, { status: 403 }); }
    if (!await hasSelectedRole(user, parsed.data.accountType)) { await supabase.auth.signOut(); return NextResponse.json({ error: "This account does not have access to the selected workspace." }, { status: 403 }); }
    return NextResponse.json({ user: { name: user.name, role: user.role }, redirect: redirectFor(parsed.data.accountType) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === "AUTH_NOT_CONFIGURED" ? "Authentication is not configured" : "Could not sign in" }, { status: 503 });
  }
}
