import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

const profileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.preprocess(
    value => typeof value === "string" && value.trim() === "" ? null : value,
    z.union([z.string().trim().regex(/^(?:\+91)?[6-9]\d{9}$/), z.null()]).optional(),
  ),
});

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Verified sign in required" }, { status: 401 });

  const [grants, seller] = await Promise.all([
    db.userRoleGrant.findMany({ where: { userId: user.id }, select: { role: true } }),
    db.seller.findUnique({
      where: { userId: user.id },
      select: {
        storeName: true,
        slug: true,
        description: true,
        website: true,
        locationName: true,
        locationState: true,
        status: true,
        verificationSubmittedAt: true,
        verificationDocumentPath: true,
      },
    }),
  ]);
  return NextResponse.json({
    profile: {
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      roles: [...new Set([user.role, ...grants.map(grant => grant.role)])],
      seller: seller ? {
        storeName: seller.storeName,
        slug: seller.slug,
        description: seller.description,
        website: seller.website,
        locationName: seller.locationName,
        locationState: seller.locationState,
        status: seller.status,
        verificationSubmittedAt: seller.verificationSubmittedAt,
        hasVerificationDocument: Boolean(seller.verificationDocumentPath),
      } : null,
    },
  });
}

export async function PATCH(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Verified sign in required" }, { status: 401 });

  const parsed = profileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid name and optional Indian mobile number", details: parsed.error.flatten() }, { status: 400 });
  }
  const suppliedPhone = parsed.data.phone;
  const phone = suppliedPhone === undefined
    ? user.phone
    : suppliedPhone === null
      ? null
      : suppliedPhone.startsWith("+")
        ? suppliedPhone
        : `+91${suppliedPhone}`;

  try {
    const profile = await db.user.update({
      where: { id: user.id },
      data: { name: parsed.data.name, phone },
      select: { name: true, email: true, phone: true, role: true },
    });
    return NextResponse.json({ profile });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Phone number is already used by another account" }, { status: 409 });
    }
    throw error;
  }
}
