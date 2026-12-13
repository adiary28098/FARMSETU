import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { supabaseServerClient } from "@/lib/auth";
import { createLocalDemoSession, isLocalDemoMode, isLoopbackHost, LOCAL_DEMO_COOKIE, verifyLocalDemoPassword } from "@/lib/local-demo-auth";
import type { Role } from "@prisma/client";
import { canAccessWorkspace, STAFF_ROLES } from "@/lib/roles";
import { ensureSellerApplication, SELLER_WORKFLOW_TRANSACTION_OPTIONS } from "@/lib/seller-applications";
const credentials = z.object({ email: z.string().trim().email().transform(value => value.toLowerCase()), password: z.string().min(1).max(128), accountType: z.enum(["CUSTOMER", "VENDOR", "DELIVERY_PARTNER", "ADMIN", "STAFF"]).default("CUSTOMER") });
type LoginWorkspace = z.infer<typeof credentials>["accountType"];
async function hasSelectedRole(user: { id: string; role: Role }, requested: LoginWorkspace) {
  const grants = await db.userRoleGrant.findMany({ where: { userId: user.id }, select: { role: true } });
  if (requested === "ADMIN") return user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  if (requested === "STAFF") {
    return STAFF_ROLES.some(role => role === user.role)
      || grants.some(grant => STAFF_ROLES.some(role => role === grant.role));
  }
  return canAccessWorkspace(user.role, grants.map(grant => grant.role), requested);
}
const sellerApplicationMessage = "Your pending seller application is ready. Complete your profile and upload verification proof from account settings for admin review.";
function redirectFor(role: LoginWorkspace) { return role === "CUSTOMER" ? "/account" : role === "VENDOR" ? "/vendor" : role === "DELIVERY_PARTNER" ? "/delivery" : role === "STAFF" || role === "ADMIN" ? "/admin" : "/account"; }
export async function POST(request: Request) {
  const parsed = credentials.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email and password" }, { status: 400 });
  if (isLocalDemoMode()) {
    if (!isLoopbackHost(request.headers.get("host"))) return NextResponse.json({ error: "Local demo sign-in is available only from this computer" }, { status: 403 });
    const userId = verifyLocalDemoPassword(parsed.data.email, parsed.data.password);
    const user = userId ? await db.user.findUnique({ where: { id: userId } }) : null;
    if (!user?.active) return NextResponse.json({ error: "Email or password is incorrect, or the account is unavailable" }, { status: 401 });
    const seller = parsed.data.accountType === "VENDOR"
      ? await db.$transaction(tx => ensureSellerApplication(tx, user), SELLER_WORKFLOW_TRANSACTION_OPTIONS)
      : null;
    if (!await hasSelectedRole(user, parsed.data.accountType)) {
      return NextResponse.json({ error: "This account does not have access to the selected workspace." }, { status: 403 });
    }
    const session = createLocalDemoSession(user.id);
    const response = NextResponse.json({
      user: { name: user.name, role: user.role },
      demo: true,
      redirect: seller && seller.status !== "APPROVED" ? "/account" : redirectFor(parsed.data.accountType),
      ...(seller && seller.status !== "APPROVED" ? { message: sellerApplicationMessage } : {}),
    });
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
      return NextResponse.json({ error: "Confirm your email using the link we sent before signing in." }, { status: 401 });
    }
    if (error || !data.user) return NextResponse.json({ error: "Email or password is incorrect" }, { status: 401 });
    const user = await db.user.findUnique({ where: { authId: data.user.id } });
    if (!user?.active) { await supabase.auth.signOut(); return NextResponse.json({ error: "Account is unavailable" }, { status: 403 }); }
    const seller = parsed.data.accountType === "VENDOR"
      ? await db.$transaction(tx => ensureSellerApplication(tx, user), SELLER_WORKFLOW_TRANSACTION_OPTIONS)
      : null;
    if (!await hasSelectedRole(user, parsed.data.accountType)) {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "This account does not have access to the selected workspace." }, { status: 403 });
    }
    return NextResponse.json({
      user: { name: user.name, role: user.role },
      redirect: seller && seller.status !== "APPROVED" ? "/account" : redirectFor(parsed.data.accountType),
      ...(seller && seller.status !== "APPROVED" ? { message: sellerApplicationMessage } : {}),
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === "AUTH_NOT_CONFIGURED" ? "Authentication is not configured" : "Could not sign in" }, { status: 503 });
  }
}
