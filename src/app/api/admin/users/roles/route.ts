import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";

const staffRole = z.enum(["ADMIN", "FINANCE_ADMIN", "OPERATIONS_ADMIN", "SUPPORT_ADMIN", "MARKETING_ADMIN", "PRODUCT_MODERATOR", "SELLER_VERIFICATION", "CONTENT_MANAGER"]);

export async function GET() {
  try { await requireRole(["SUPER_ADMIN"]); } catch { return NextResponse.json({ error: "Master Admin access required" }, { status: 403 }); }
  const users = await db.user.findMany({ where: { active: true }, select: { id: true, name: true, email: true, role: true, roleGrants: { select: { id: true, role: true } } }, orderBy: { createdAt: "desc" }, take: 100 });
  return NextResponse.json({ users });
}

export async function POST(request: Request) {
  let actor; try { actor = await requireRole(["SUPER_ADMIN"]); } catch { return NextResponse.json({ error: "Master Admin access required" }, { status: 403 }); }
  const parsed = z.object({ email: z.string().email().transform(value => value.toLowerCase()), role: staffRole }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid staff role and enter the registered user's email." }, { status: 400 });
  const target = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (!target?.active) return NextResponse.json({ error: "No active registered user found for that email." }, { status: 404 });
  if (target.role === parsed.data.role) return NextResponse.json({ error: "That role is already the user's primary role." }, { status: 409 });
  try {
    await db.$transaction(async tx => {
      await tx.userRoleGrant.create({ data: { userId: target.id, role: parsed.data.role } });
      await tx.auditLog.create({ data: { actorId: actor.id, action: "STAFF_ROLE_GRANTED", entity: "User", entityId: target.id, metadata: { role: parsed.data.role } } });
    });
    return NextResponse.json({ message: `${parsed.data.role} access granted to ${target.email}.` }, { status: 201 });
  } catch { return NextResponse.json({ error: "That user already has this role." }, { status: 409 }); }
}

export async function DELETE(request: Request) {
  let actor; try { actor = await requireRole(["SUPER_ADMIN"]); } catch { return NextResponse.json({ error: "Master Admin access required" }, { status: 403 }); }
  const parsed = z.object({ grantId: z.string().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Role grant is required." }, { status: 400 });
  const grant = await db.userRoleGrant.findUnique({ where: { id: parsed.data.grantId }, include: { user: { select: { email: true } } } });
  if (!grant || !staffRole.safeParse(grant.role).success) return NextResponse.json({ error: "Only staff-role grants can be removed here." }, { status: 404 });
  await db.$transaction(async tx => {
    await tx.userRoleGrant.delete({ where: { id: grant.id } });
    await tx.auditLog.create({ data: { actorId: actor.id, action: "STAFF_ROLE_REVOKED", entity: "User", entityId: grant.userId, metadata: { role: grant.role, email: grant.user.email } } });
  });
  return NextResponse.json({ message: `${grant.role} access revoked.` });
}
