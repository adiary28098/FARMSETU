import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, supabaseServerClient } from "@/lib/auth";
import { db } from "@/lib/db";
import { isLocalDemoMode, setLocalDemoPassword } from "@/lib/local-demo-auth";
const passwordSchema = z.object({
  password: z.string().min(10).max(128),
  confirmPassword: z.string().min(10).max(128),
}).refine(value => value.password === value.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});
export async function PATCH(request: Request) {
  const parsed = passwordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter a valid password" }, { status: 400 });
  if (isLocalDemoMode()) {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Sign in to your local demo account before changing its password" }, { status: 401 });
    try { setLocalDemoPassword(user.id, user.email, parsed.data.password); return NextResponse.json({ message: "Local demo password updated." }); }
    catch { return NextResponse.json({ error: "Local demo password could not be updated" }, { status: 500 }); }
  }
  try {
    const supabase = await supabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in or open a password reset link first" }, { status: 401 });
    const account = await db.user.findUnique({ where: { authId: user.id }, select: { active: true } });
    if (!account?.active) return NextResponse.json({ error: "Account is unavailable" }, { status: 403 });
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) return NextResponse.json({ error: "Password could not be updated" }, { status: 400 });
    return NextResponse.json({ message: "Password updated." });
  } catch { return NextResponse.json({ error: "Password reset is not configured" }, { status: 503 }); }
}
