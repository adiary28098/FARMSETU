import { NextResponse } from "next/server";
import { supabaseServerClient } from "@/lib/auth";
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    try { const supabase = await supabaseServerClient(); const { error } = await supabase.auth.exchangeCodeForSession(code); if (!error) { const next = url.searchParams.get("next"); return NextResponse.redirect(new URL(next?.startsWith("/") && !next.startsWith("//") ? next : "/", url.origin)); } }
    catch { /* Redirect to a safe error state without exposing provider details. */ }
  }
  return NextResponse.redirect(new URL("/login?error=verification", url.origin));
}
