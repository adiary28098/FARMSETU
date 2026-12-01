import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServerClient } from "@/lib/auth";
import { isLocalDemoMode } from "@/lib/local-demo-auth";
const emailSchema = z.object({ email: z.string().email().transform(value => value.toLowerCase()) });
export async function POST(request: Request) {
  const parsed = emailSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  if (isLocalDemoMode()) return NextResponse.json({ error: "Email delivery is not configured in local demo mode. Sign in and change the password from account settings." }, { status: 501 });
  try {
    const supabase = await supabaseServerClient();
    await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/auth/callback?next=/account/password` });
    return NextResponse.json({ message: "If the address belongs to an account, a password reset link will be sent." });
  } catch { return NextResponse.json({ error: "Password reset is not configured" }, { status: 503 }); }
}
