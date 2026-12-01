import { NextResponse } from "next/server";
import { supabaseServerClient } from "@/lib/auth";
import { isLocalDemoMode, LOCAL_DEMO_COOKIE } from "@/lib/local-demo-auth";
export async function POST() {
  if (isLocalDemoMode()) {
    const response = NextResponse.json({ ok: true, demo: true });
    response.cookies.set(LOCAL_DEMO_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 0 });
    return response;
  }
  try { const supabase = await supabaseServerClient(); await supabase.auth.signOut(); return NextResponse.json({ ok: true }); }
  catch { return NextResponse.json({ error: "Authentication is not configured" }, { status: 503 }); }
}
