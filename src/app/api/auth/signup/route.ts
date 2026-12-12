import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { supabaseServerClient } from "@/lib/auth";
import { authRedirectUrl } from "@/lib/auth-redirect";
import { isLocalDemoMode, isLoopbackHost, setLocalDemoPassword } from "@/lib/local-demo-auth";
import { ensureSellerApplication, SELLER_WORKFLOW_TRANSACTION_OPTIONS } from "@/lib/seller-applications";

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

async function saveSignup(
  authId: string,
  input: { email: string; name: string; phone: string | null },
  accountType: "CUSTOMER" | "VENDOR",
) {
  return db.$transaction(async tx => {
    const user = await tx.user.upsert({
      where: { authId },
      create: { authId, ...input },
      update: { name: input.name, phone: input.phone },
    });
    if (accountType === "VENDOR") await ensureSellerApplication(tx, user);
    return user;
  }, SELLER_WORKFLOW_TRANSACTION_OPTIONS);
}

function signupAuthError(code: string | undefined) {
  switch (code) {
    case "over_email_send_rate_limit":
      return {
        status: 503,
        message: "Too many signup emails were requested. Wait a few minutes before trying again, or contact support if the issue continues.",
      };
    case "email_address_invalid":
      return { status: 400, message: "Supabase could not use that email address. Check it and try again." };
    case "weak_password":
      return { status: 400, message: "Choose a stronger password that meets the password requirements." };
    case "signup_disabled":
    case "email_provider_disabled":
      return { status: 503, message: "Email account creation is disabled in Supabase. Enable email signups in the Auth provider settings." };
    default:
      return { status: 503, message: "Could not create the account. Check Supabase Auth email settings and try again." };
  }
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
        const created = await tx.user.create({ data: { email, name: parsed.data.name, phone, role: "CUSTOMER" } });
        if (parsed.data.accountType === "VENDOR") await ensureSellerApplication(tx, created);
        return created;
      }, SELLER_WORKFLOW_TRANSACTION_OPTIONS);
      setLocalDemoPassword(user.id, email, parsed.data.password);
      const message = parsed.data.accountType === "VENDOR"
        ? "Local demo account and pending seller application created. Sign in to complete your profile and upload verification proof."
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
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: { name: parsed.data.name },
        emailRedirectTo: authRedirectUrl(request, "/auth/callback?next=/account"),
      },
    });
    const duplicateAccount = error?.code === "user_already_exists" ||
      error?.code === "email_exists" ||
      (!error && data.user?.identities?.length === 0);
    let authUser = error ? null : data.user;
    let recoveredExistingAccount = false;
    if (duplicateAccount) {
      if (parsed.data.accountType !== "VENDOR") {
        return NextResponse.json({ error: "An account already uses this email. Sign in or reset your password instead." }, { status: 409 });
      }
      const { data: signedIn, error: signInError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (signInError?.code === "email_not_confirmed") {
        return NextResponse.json({ error: "An account already uses this email. Check your inbox and confirm your email before signing in." }, { status: 409 });
      }
      if (signInError || !signedIn.user) {
        return NextResponse.json({
          error: "This email already has an account. Check your password or sign in to submit a seller application.",
        }, { status: 409 });
      }
      authUser = signedIn.user;
      recoveredExistingAccount = true;
    } else if (error) {
      console.error("Supabase sign-up rejected", { code: error.code, status: error.status });
      const failure = signupAuthError(error.code);
      return NextResponse.json({ error: failure.message }, { status: failure.status });
    }
    if (!authUser) {
      console.error("Supabase sign-up returned no user");
      return NextResponse.json({ error: "Authentication could not complete sign-up. Please try again later." }, { status: 503 });
    }
    const phone = parsed.data.phone
      ? parsed.data.phone.startsWith("+") ? parsed.data.phone : `+91${parsed.data.phone}`
      : null;
    await saveSignup(authUser.id, { email: parsed.data.email, name: parsed.data.name, phone }, parsed.data.accountType);
    if (!data.session && !recoveredExistingAccount) {
      const message = parsed.data.accountType === "VENDOR"
        ? "Account and pending seller application created. Check your email and confirm your address before signing in; then complete your seller profile and upload verification proof."
        : "Account created. Check your email and confirm your address before signing in.";
      return NextResponse.json({ message }, { status: 202 });
    }
    if (recoveredExistingAccount) {
      return NextResponse.json({ message: "Your seller application is ready. Complete your profile and upload verification proof from account settings.", redirect: "/account" }, { status: 200 });
    }
    const message = parsed.data.accountType === "VENDOR"
      ? "Account and pending seller application created. Complete your profile and upload verification proof from account settings."
      : "Account created. You are signed in and can start shopping.";
    return NextResponse.json({ message, redirect: "/account" }, { status: 201 });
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
