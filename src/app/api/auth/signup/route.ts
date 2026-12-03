import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { supabaseServerClient } from "@/lib/auth";
import { isLocalDemoMode, isLoopbackHost, setLocalDemoPassword } from "@/lib/local-demo-auth";
import { createSellerSlug, sellerWebsiteSchema } from "@/lib/seller-profile";

const optionalText = (max: number) => z.preprocess(
  value => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().max(max).optional(),
);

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
  storeName: optionalText(100),
  slug: z.preprocess(
    value => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100).optional(),
  ),
  description: optionalText(2000),
  website: z.preprocess(
    value => typeof value === "string" && value.trim() === "" ? undefined : value,
    sellerWebsiteSchema.optional(),
  ),
  locationName: optionalText(120),
  locationState: optionalText(80),
  locationLat: z.number().min(-90).max(90).optional(),
  locationLng: z.number().min(-180).max(180).optional(),
}).refine(value => (value.locationLat === undefined) === (value.locationLng === undefined), {
  message: "Share both location coordinates or neither.",
});

type SellerDetails = {
  storeName: string;
  slug: string;
  description: string;
  website?: string;
  locationName?: string;
  locationState?: string;
  locationLat?: number;
  locationLng?: number;
};

function makeSellerDetails(
  input: Partial<SellerDetails>,
  userId: string,
  userName: string,
): SellerDetails {
  const storeName = input.storeName || `${userName.trim()} Farm`;
  return {
    storeName,
    slug: input.slug || createSellerSlug(storeName, userId),
    description: input.description ?? "",
    website: input.website,
    locationName: input.locationName,
    locationState: input.locationState,
    locationLat: input.locationLat,
    locationLng: input.locationLng,
  };
}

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
  seller?: SellerDetails,
) {
  return db.$transaction(async tx => {
    const user = await tx.user.upsert({
      where: { authId },
      create: { authId, ...input },
      update: { name: input.name, phone: input.phone },
    });
    if (!seller) return user;

    const existingSeller = await tx.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!existingSeller) {
      const profile = await tx.seller.create({ data: { ...seller, userId: user.id, status: "PENDING" } });
      await tx.auditLog.create({ data: { actorId: user.id, action: "SELLER_APPLICATION_SUBMITTED", entity: "Seller", entityId: profile.id } });
    }
    await tx.userRoleGrant.upsert({
      where: { userId_role: { userId: user.id, role: "VENDOR" } },
      create: { userId: user.id, role: "VENDOR" },
      update: {},
    });
    return user;
  });
}

export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check your name, email, optional Indian mobile number, and password (10 characters minimum).", details: parsed.error.flatten() }, { status: 400 });
  let sellerDetails: SellerDetails | undefined;
  if (parsed.data.accountType === "VENDOR") {
    sellerDetails = {
      storeName: parsed.data.storeName || `${parsed.data.name.trim()} Farm`,
      slug: parsed.data.slug ?? "",
      description: parsed.data.description ?? "",
      website: parsed.data.website,
      locationName: parsed.data.locationName,
      locationState: parsed.data.locationState,
      locationLat: parsed.data.locationLat === undefined ? undefined : Math.round(parsed.data.locationLat * 1000) / 1000,
      locationLng: parsed.data.locationLng === undefined ? undefined : Math.round(parsed.data.locationLng * 1000) / 1000,
    };
    if (parsed.data.slug && await db.seller.findUnique({ where: { slug: parsed.data.slug }, select: { id: true } })) {
      return NextResponse.json({ error: "That farm or store web address is already in use." }, { status: 409 });
    }
  }
  if (isLocalDemoMode()) {
    if (!isLoopbackHost(request.headers.get("host"))) return NextResponse.json({ error: "Local demo sign-up is available only from this computer" }, { status: 403 });
    try {
      const email = parsed.data.email.toLowerCase();
      const user = await db.$transaction(async tx => {
        const phone = parsed.data.phone
          ? parsed.data.phone.startsWith("+") ? parsed.data.phone : `+91${parsed.data.phone}`
          : null;
        const created = await tx.user.create({ data: { email, name: parsed.data.name, phone, role: "CUSTOMER" } });
        if (sellerDetails) {
          const seller = await tx.seller.create({ data: { ...makeSellerDetails(sellerDetails, created.id, parsed.data.name), userId: created.id, status: "PENDING" } });
          await tx.userRoleGrant.create({ data: { userId: created.id, role: "VENDOR" } });
          await tx.auditLog.create({ data: { actorId: created.id, action: "SELLER_APPLICATION_SUBMITTED", entity: "Seller", entityId: seller.id } });
        }
        return created;
      });
      setLocalDemoPassword(user.id, email, parsed.data.password);
      const message = sellerDetails
        ? "Farmer/seller account created. Sign in to complete your profile and upload a verification proof before approval."
        : "Local demo account created. Email confirmation is disabled in local demo mode; sign in with the password you chose.";
      return NextResponse.json({ message, demo: true }, { status: 201 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ error: "The email, phone, or store address may already be registered." }, { status: 409 });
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
    if (duplicateAccount && sellerDetails) {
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
          message: "A new confirmation email was sent. Confirm your email, then return here and retry seller signup.",
        }, { status: 200 });
      }
      if (signInError || !signedIn.user?.email_confirmed_at) {
        return NextResponse.json({
          error: "This email may already have an account. If you started signup earlier, confirm your email and sign in, then apply to sell from For farmers. Otherwise, try signing in or resetting your password.",
        }, { status: 409 });
      }
      authUser = signedIn.user;
      recoveredExistingAccount = true;
    } else if (duplicateAccount) {
      return NextResponse.json({ error: "An account may already use this email. Try signing in or resetting your password." }, { status: 409 });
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
    await saveSignup(authUser.id, { email: parsed.data.email, name: parsed.data.name, phone }, sellerDetails ? makeSellerDetails(sellerDetails, authUser.id, parsed.data.name) : undefined);
    if (recoveredExistingAccount) {
      return NextResponse.json({ message: "Your seller account is ready.", redirect: "/vendor" }, { status: 200 });
    }
    const message = sellerDetails
      ? "Farmer/seller account created. Verify your email, then sign in to complete your profile and upload a verification proof before approval."
      : "Account created. Verify your email before signing in.";
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    const configured = error instanceof Error && error.message === "AUTH_NOT_CONFIGURED";
    if (configured) return NextResponse.json({ error: "Authentication is not configured" }, { status: 503 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "The email, phone, or store address may already be registered." }, { status: 409 });
    }
    console.error("Sign-up failed", error);
    return NextResponse.json({ error: "Could not create account right now. Please try again later." }, { status: 500 });
  }
}
