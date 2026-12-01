import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, supabaseServerClient } from "@/lib/auth";
import { isLocalDemoMode, setLocalDemoPassword } from "@/lib/local-demo-auth";
const passwordSchema = z.object({ password: z.string().min(10).max(128) });
export async function PATCH(request: Request) {
  const parsed = passwordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Password must be 10 to 128 characters" }, { status: 400 });
  if (isLocalDemoMode()) {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Sign in to your local demo account before changing its password" }, { status: 401 });
    try { setLocalDemoPassword(user.id, user.email, parsed.data.password); return NextResponse.json({ message: "Local demo password updated." }); }
    catch { return NextResponse.json({ error: "Local demo password could not be updated" }, { status: 500 }); }
  }
  try {
    const supabase = await supabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Open the password reset link first" }, { status: 401 });
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) return NextResponse.json({ error: "Password could not be updated" }, { status: 400 });
    return NextResponse.json({ message: "Password updated. Sign in with your new password." });
  } catch { return NextResponse.json({ error: "Password reset is not configured" }, { status: 503 }); }
}
