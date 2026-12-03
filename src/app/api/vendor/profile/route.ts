import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { sellerWebsiteSchema } from "@/lib/seller-profile";

const clearableText = (max: number) => z.preprocess(
  value => typeof value === "string" && value.trim() === "" ? null : value,
  z.string().trim().max(max).nullable().optional(),
);

const schema = z.object({
  storeName: z.string().trim().min(2).max(100),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
  description: z.string().trim().max(2000).optional(),
  website: z.preprocess(value => typeof value === "string" && value.trim() === "" ? null : value, sellerWebsiteSchema.nullable().optional()),
  locationName: clearableText(120),
  locationState: clearableText(80),
});

export async function PATCH(request: Request) {
  let user;
  try {
    user = await requireRole(["CUSTOMER", "VENDOR"]);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Sign in to edit your seller profile." }, { status: 403 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Check your seller profile details and website URL.", details: parsed.error.flatten() }, { status: 400 });
  }

  const seller = await db.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!seller) return NextResponse.json({ error: "Seller application not found." }, { status: 404 });

  try {
    const updated = await db.seller.update({
      where: { id: seller.id },
      data: {
        storeName: parsed.data.storeName,
        slug: parsed.data.slug,
        description: parsed.data.description ?? "",
        website: parsed.data.website,
        locationName: parsed.data.locationName,
        locationState: parsed.data.locationState,
      },
      select: { storeName: true, slug: true, description: true, website: true, locationName: true, locationState: true },
    });
    return NextResponse.json({ seller: updated });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "That store web address is already in use." }, { status: 409 });
    }
    throw error;
  }
}
