import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { supabaseServerClient } from "@/lib/auth";
import { isLocalDemoMode, isLoopbackHost, setLocalDemoPassword } from "@/lib/local-demo-auth";

const signupSchema = z.object({ name: z.string().trim().min(2).max(100), email: z.string().trim().email().max(254).transform(value => value.toLowerCase()), phone: z.string().trim().regex(/^(?:\+91)?[6-9]\d{9}$/), password: z.string().min(10).max(128), accountType: z.string().default("CUSTOMER") });
export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check your name, email, Indian mobile number, and password (10 characters minimum).", details: parsed.error.flatten() }, { status: 400 });
  if (parsed.data.accountType !== "CUSTOMER") return NextResponse.json({ error: "Seller and administrator accounts can only be provisioned by the Master Admin." }, { status: 403 });
  if (isLocalDemoMode()) {
    if (!isLoopbackHost(request.headers.get("host"))) return NextResponse.json({ error: "Local demo sign-up is available only from this computer" }, { status: 403 });
    try {
      const email = parsed.data.email.toLowerCase();
      const phone = parsed.data.phone.startsWith("+") ? parsed.data.phone : `+91${parsed.data.phone}`;
      const user = await db.user.create({ data: { email, name: parsed.data.name, phone, role: "CUSTOMER" } });
      setLocalDemoPassword(user.id, email, parsed.data.password);
      return NextResponse.json({ message: "Local demo account created. Email confirmation is disabled in local demo mode; sign in with the password you chose.", demo: true }, { status: 201 });
    } catch {
      return NextResponse.json({ error: "Could not create account. The email or phone may already be registered." }, { status: 409 });
    }
  }
  try {
    const supabase = await supabaseServerClient();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const { data, error } = await supabase.auth.signUp({ email: parsed.data.email, password: parsed.data.password, options: { emailRedirectTo: `${appUrl}/auth/callback`, data: { name: parsed.data.name } } });
    if (error || !data.user) return NextResponse.json({ error: "Could not create account. Check your details or try signing in." }, { status: 400 });
    await db.user.upsert({ where: { authId: data.user.id }, create: { authId: data.user.id, email: parsed.data.email, name: parsed.data.name, phone: parsed.data.phone.startsWith("+") ? parsed.data.phone : `+91${parsed.data.phone}` }, update: { name: parsed.data.name, phone: parsed.data.phone.startsWith("+") ? parsed.data.phone : `+91${parsed.data.phone}` } });
    return NextResponse.json({ message: "Account created. Verify your email before signing in." }, { status: 201 });
  } catch (error) {
    const configured = error instanceof Error && error.message === "AUTH_NOT_CONFIGURED";
    return NextResponse.json({ error: configured ? "Authentication is not configured" : "Could not create account. The email or phone may already be registered." }, { status: configured ? 503 : 409 });
  }
}
