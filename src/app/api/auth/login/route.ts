import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { supabaseServerClient } from "@/lib/auth";
import { createLocalDemoSession, isLocalDemoMode, isLoopbackHost, LOCAL_DEMO_COOKIE, verifyLocalDemoPassword } from "@/lib/local-demo-auth";
import type { Role } from "@prisma/client";
import { canAccessWorkspace } from "@/lib/roles";
const credentials = z.object({ email: z.string().trim().email().transform(value => value.toLowerCase()), password: z.string().min(1).max(128), accountType: z.enum(["CUSTOMER", "VENDOR", "DELIVERY_PARTNER", "ADMIN"]).default("CUSTOMER") });
async function hasSelectedRole(user: { id: string; role: Role }, requested: Role) {
  const grants = await db.userRoleGrant.findMany({ where: { userId: user.id }, select: { role: true } });
  return canAccessWorkspace(user.role, grants.map(grant => grant.role), requested);
}
const sellerApplicationMessage = "You are signed in with your customer account. Submit a seller application; an admin must approve it before you can sell.";
function redirectFor(role: string) { return role === "CUSTOMER" ? "/account" : role === "VENDOR" ? "/vendor" : role === "DELIVERY_PARTNER" ? "/delivery" : "/admin"; }
export async function POST(request: Request) {
  const parsed = credentials.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email and password" }, { status: 400 });
  if (isLocalDemoMode()) {
    if (!isLoopbackHost(request.headers.get("host"))) return NextResponse.json({ error: "Local demo sign-in is available only from this computer" }, { status: 403 });
    const userId = verifyLocalDemoPassword(parsed.data.email, parsed.data.password);
    const user = userId ? await db.user.findUnique({ where: { id: userId } }) : null;
    if (!user?.active) return NextResponse.json({ error: "Email or password is incorrect, or the account is unavailable" }, { status: 401 });
    if (!await hasSelectedRole(user, parsed.data.accountType)) {
      if (parsed.data.accountType === "VENDOR" && !await db.seller.findUnique({ where: { userId: user.id }, select: { id: true } })) {
        const session = createLocalDemoSession(user.id);
        const response = NextResponse.json({ user: { name: user.name, role: user.role }, demo: true, message: sellerApplicationMessage, redirect: "/sell" });
        response.cookies.set(LOCAL_DEMO_COOKIE, session.token, { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: session.maxAge });
        return response;
      }
      return NextResponse.json({ error: "This account does not have access to the selected workspace." }, { status: 403 });
    }
    const session = createLocalDemoSession(user.id);
    const response = NextResponse.json({ user: { name: user.name, role: user.role }, demo: true, redirect: redirectFor(parsed.data.accountType) });
    response.cookies.set(LOCAL_DEMO_COOKIE, session.token, { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: session.maxAge });
    return response;
  }
  try {
    const supabase = await supabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (error?.code === "email_not_confirmed") {
      return NextResponse.json({ error: "Email confirmation is still enabled in Supabase. Disable Confirm email under Authentication > Providers > Email, then try again." }, { status: 503 });
    }
    if (error || !data.user) return NextResponse.json({ error: "Email or password is incorrect" }, { status: 401 });
    const user = await db.user.findUnique({ where: { authId: data.user.id } });
    if (!user?.active) { await supabase.auth.signOut(); return NextResponse.json({ error: "Account is unavailable" }, { status: 403 }); }
    if (!await hasSelectedRole(user, parsed.data.accountType)) {
      if (parsed.data.accountType === "VENDOR" && !await db.seller.findUnique({ where: { userId: user.id }, select: { id: true } })) {
        return NextResponse.json({ user: { name: user.name, role: user.role }, message: sellerApplicationMessage, redirect: "/sell" });
      }
      await supabase.auth.signOut();
      return NextResponse.json({ error: "This account does not have access to the selected workspace." }, { status: 403 });
    }
    return NextResponse.json({ user: { name: user.name, role: user.role }, redirect: redirectFor(parsed.data.accountType) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === "AUTH_NOT_CONFIGURED" ? "Authentication is not configured" : "Could not sign in" }, { status: 503 });
  }
}
