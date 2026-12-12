import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { createSellerSlug, sellerWebsiteSchema } from "@/lib/seller-profile";
import { SELLER_WORKFLOW_TRANSACTION_OPTIONS } from "@/lib/seller-applications";

const optionalText = (max: number) => z.preprocess(
  value => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().max(max).optional(),
);

const applicationSchema = z.object({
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
});

export async function POST(request: Request) {
  let user; try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Sign in with a customer account to apply as a seller" }, { status: 403 }); }
  const parsed = applicationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check your seller profile details and website URL", details: parsed.error.flatten() }, { status: 400 });
  const storeName = parsed.data.storeName || `${user.name.trim()} Farm`;
  const slug = parsed.data.slug || createSellerSlug(storeName, user.id);
  try {
    const seller = await db.$transaction(async tx => {
      const existing = await tx.seller.findUnique({ where: { userId: user.id } });
      if (existing && existing.status !== "PENDING" && existing.status !== "REJECTED") {
        throw new Error("SELLER_APPLICATION_CLOSED");
      }
      const seller = existing
        ? await tx.seller.update({
          where: { id: existing.id },
          data: {
            storeName,
            slug,
            description: parsed.data.description ?? "",
            website: parsed.data.website,
            status: "PENDING",
            verifiedAt: null,
          },
        })
        : await tx.seller.create({
          data: {
            storeName,
            slug,
            description: parsed.data.description ?? "",
            website: parsed.data.website,
            userId: user.id,
            status: "PENDING",
          },
        });
      await tx.userRoleGrant.upsert({
        where: { userId_role: { userId: user.id, role: "VENDOR" } },
        create: { userId: user.id, role: "VENDOR" },
        update: {},
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: existing?.status === "REJECTED"
            ? "SELLER_APPLICATION_RESUBMITTED"
            : existing
              ? "SELLER_APPLICATION_UPDATED"
              : "SELLER_APPLICATION_SUBMITTED",
          entity: "Seller",
          entityId: seller.id,
        },
      });
      return seller;
    }, SELLER_WORKFLOW_TRANSACTION_OPTIONS);
    return NextResponse.json({ seller }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "SELLER_APPLICATION_CLOSED") {
      return NextResponse.json({ error: "This seller application is already approved or closed. Update your seller profile from account settings." }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "An application already exists or the store URL is already in use." }, { status: 409 });
    }
    throw error;
  }
}
