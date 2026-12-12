import type { Prisma } from "@prisma/client";
import { createSellerSlug } from "@/lib/seller-profile";

export const SELLER_WORKFLOW_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 15_000 } as const;

export async function ensureSellerApplication(
  tx: Prisma.TransactionClient,
  user: { id: string; name: string },
) {
  const existing = await tx.seller.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });
  const storeName = `${user.name.trim()} Farm`.slice(0, 100).trim();
  const seller = await tx.seller.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      storeName,
      slug: createSellerSlug(storeName, user.id),
      status: "PENDING",
    },
    update: {},
  });

  await tx.userRoleGrant.upsert({
    where: { userId_role: { userId: user.id, role: "VENDOR" } },
    create: { userId: user.id, role: "VENDOR" },
    update: {},
  });
  if (!existing) {
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "SELLER_APPLICATION_SUBMITTED",
        entity: "Seller",
        entityId: seller.id,
      },
    });
  }
  return seller;
}
