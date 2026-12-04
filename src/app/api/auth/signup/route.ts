import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { supabaseServerClient } from "@/lib/auth";
import { isLocalDemoMode, isLoopbackHost, setLocalDemoPassword } from "@/lib/local-demo-auth";

const optionalPhone = z.preprocess(
  value => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().regex(/^(?:\+91)?[6-9]\d{9}$/).optional(),
);

const signupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  phone: optionalPhone,
  password: z.string().min(10).max(128),
  accountType: z.enum(["CUSTOMER", "VENDOR"]).default("CUSTOMER"),
});

function authCallbackUrl(request: Request) {
  const vercelHost = process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL
    : process.env.VERCEL === "1" ? process.env.VERCEL_URL : undefined;
  const appUrl = vercelHost
    ? `https://${vercelHost}`
    : process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  return new URL("/auth/callback", appUrl).toString();
}

async function saveSignup(
  authId: string,
  input: { email: string; name: string; phone: string | null },
) {
  return db.$transaction(async tx => {
    return tx.user.upsert({
      where: { authId },
      create: { authId, ...input },
      update: { name: input.name, phone: input.phone },
    });
  });
}

export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check your name, email, optional Indian mobile number, and password (10 characters minimum).", details: parsed.error.flatten() }, { status: 400 });
  if (isLocalDemoMode()) {
    if (!isLoopbackHost(request.headers.get("host"))) return NextResponse.json({ error: "Local demo sign-up is available only from this computer" }, { status: 403 });
    try {
      const email = parsed.data.email.toLowerCase();
      const user = await db.$transaction(async tx => {
        const phone = parsed.data.phone
          ? parsed.data.phone.startsWith("+") ? parsed.data.phone : `+91${parsed.data.phone}`
          : null;
        return tx.user.create({ data: { email, name: parsed.data.name, phone, role: "CUSTOMER" } });
      });
      setLocalDemoPassword(user.id, email, parsed.data.password);
      const message = parsed.data.accountType === "VENDOR"
        ? "Local demo account created. Sign in, then submit your seller application to add farm details."
        : "Local demo account created. Email confirmation is disabled in local demo mode; sign in with the password you chose.";
      return NextResponse.json({ message, demo: true }, { status: 201 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ error: "The email or phone number may already be registered." }, { status: 409 });
      }
      throw error;
    }
  }
  try {
    const supabase = await supabaseServerClient();
    const emailRedirectTo = authCallbackUrl(request);
    const { data, error } = await supabase.auth.signUp({ email: parsed.data.email, password: parsed.data.password, options: { emailRedirectTo, data: { name: parsed.data.name } } });
    const duplicateAccount = error?.code === "user_already_exists" ||
      (!error && data.user?.identities?.length === 0);
    let authUser = error ? null : data.user;
    let recoveredExistingAccount = false;
    if (duplicateAccount) {
      const { data: signedIn, error: signInError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (signInError?.code === "email_not_confirmed") {
        const { error: resendError } = await supabase.auth.resend({
          type: "signup",
          email: parsed.data.email,
          options: { emailRedirectTo },
        });
        if (resendError) {
          console.error("Supabase signup confirmation resend failed", { code: resendError.code, status: resendError.status });
          return NextResponse.json({
            error: "Your account still needs email verification. Use the confirmation email already sent, or try again later.",
          }, { status: 503 });
        }
        return NextResponse.json({
          message: parsed.data.accountType === "VENDOR"
            ? "A new confirmation email was sent. Confirm your email, then return here and retry seller signup."
            : "A new confirmation email was sent. Confirm your email, then sign in.",
        }, { status: 200 });
      }
      if (signInError || !signedIn.user?.email_confirmed_at) {
        return NextResponse.json({
          error: "This email may already have an account. If signup is unfinished, confirm your email and try again. Otherwise, try signing in or resetting your password.",
        }, { status: 409 });
      }
      if (parsed.data.accountType !== "VENDOR") {
        return NextResponse.json({ error: "An account already uses this email. Sign in or reset your password instead." }, { status: 409 });
      }
      authUser = signedIn.user;
      recoveredExistingAccount = true;
    } else if (error) {
      console.error("Supabase sign-up rejected", { code: error.code, status: error.status });
      return NextResponse.json({ error: "Could not create account. Check your details or try signing in." }, { status: 400 });
    }
    if (!authUser) {
      console.error("Supabase sign-up returned no user");
      return NextResponse.json({ error: "Authentication could not complete sign-up. Please try again later." }, { status: 503 });
    }
    const phone = parsed.data.phone
      ? parsed.data.phone.startsWith("+") ? parsed.data.phone : `+91${parsed.data.phone}`
      : null;
    await saveSignup(authUser.id, { email: parsed.data.email, name: parsed.data.name, phone });
    if (recoveredExistingAccount) {
      return NextResponse.json({ message: "Your account is ready. Submit your seller application to add farm details.", redirect: "/sell" }, { status: 200 });
    }
    const message = parsed.data.accountType === "VENDOR"
      ? "Account created. Verify your email, then sign in and submit your seller application to add farm details."
      : "Account created. Verify your email before signing in.";
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    const configured = error instanceof Error && error.message === "AUTH_NOT_CONFIGURED";
    if (configured) return NextResponse.json({ error: "Authentication is not configured" }, { status: 503 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "The email or phone number may already be registered." }, { status: 409 });
    }
    console.error("Sign-up failed", error);
    return NextResponse.json({ error: "Could not create account right now. Please try again later." }, { status: 500 });
  }
}
