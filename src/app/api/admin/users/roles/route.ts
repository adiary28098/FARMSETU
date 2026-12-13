import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { authRedirectUrl } from "@/lib/auth-redirect";
import { requireMasterAdmin } from "@/lib/auth";
import { STAFF_ROLES } from "@/lib/roles";
import { isLocalDemoMode } from "@/lib/local-demo-auth";

const staffRole = z.enum(STAFF_ROLES);

export async function GET() {
  try { await requireMasterAdmin(); } catch { return NextResponse.json({ error: "Admin access required" }, { status: 403 }); }
  const users = await db.user.findMany({
    where: {
      active: true,
      OR: [
        { role: { in: [...STAFF_ROLES] } },
        { roleGrants: { some: { role: { in: [...STAFF_ROLES] } } } },
      ],
    },
    select: { id: true, name: true, email: true, role: true, roleGrants: { select: { id: true, role: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return NextResponse.json({ users });
}

export async function POST(request: Request) {
  let actor; try { actor = await requireMasterAdmin(); } catch { return NextResponse.json({ error: "Admin access required" }, { status: 403 }); }
  const parsed = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
    role: staffRole,
  }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a staff member's name, valid email, and staff role." }, { status: 400 });
  const target = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (target && !target.active) return NextResponse.json({ error: "That account is inactive and cannot be granted staff access." }, { status: 409 });
  if (target && !target.authId && !isLocalDemoMode()) {
    return NextResponse.json({ error: "That account is not linked to sign-in yet. Ask the person to register before granting staff access." }, { status: 409 });
  }
  if (target && (target.role === "ADMIN" || target.role === "SUPER_ADMIN")) {
    return NextResponse.json({ error: "The admin account cannot be changed through staff access controls." }, { status: 409 });
  }
  if (target) {
    if (target.role === parsed.data.role) return NextResponse.json({ error: "That user already has this staff role." }, { status: 409 });
    try {
      await db.$transaction(async tx => {
        await tx.userRoleGrant.create({ data: { userId: target.id, role: parsed.data.role } });
        await tx.auditLog.create({ data: { actorId: actor.id, action: "STAFF_ROLE_GRANTED", entity: "User", entityId: target.id, metadata: { role: parsed.data.role } } });
      });
      return NextResponse.json({ message: `${parsed.data.role} access granted to ${target.email}.` }, { status: 201 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ error: "That user already has this role." }, { status: 409 });
      }
      throw error;
    }
  }

  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Staff invitations are not configured. Set the server-only Supabase secret key." }, { status: 503 });

  const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await supabase.auth.admin.inviteUserByEmail(parsed.data.email, {
    data: { name: parsed.data.name },
    redirectTo: authRedirectUrl(request, "/auth/callback?next=/account/password"),
  });
  if (error || !data.user) {
    if (error?.code === "email_exists" || error?.code === "user_already_exists") {
      return NextResponse.json({ error: "That email already has a sign-in account. Sign in once, then ask the admin to grant its staff role." }, { status: 409 });
    }
    console.error("Staff invitation failed", { code: error?.code, status: error?.status });
    return NextResponse.json({ error: "Could not send the staff invitation. Check Supabase Auth email settings and try again." }, { status: 503 });
  }

  try {
    const created = await db.$transaction(async tx => {
      const user = await tx.user.create({
        data: { authId: data.user.id, email: parsed.data.email, name: parsed.data.name, role: "STAFF" },
      });
      await tx.userRoleGrant.create({ data: { userId: user.id, role: parsed.data.role } });
      await tx.auditLog.create({
        data: { actorId: actor.id, action: "STAFF_INVITED", entity: "User", entityId: user.id, metadata: { role: parsed.data.role } },
      });
      return user;
    });
    return NextResponse.json({ message: `Invitation sent to ${created.email} with ${parsed.data.role} access.` }, { status: 201 });
  } catch (databaseError) {
    const { error: cleanupError } = await supabase.auth.admin.deleteUser(data.user.id);
    if (cleanupError) {
      console.error("Staff invitation rollback failed", { authUserId: data.user.id, code: cleanupError.code });
      return NextResponse.json({ error: "The invite was sent, but staff access could not be saved. Contact support before inviting this address again." }, { status: 500 });
    }
    console.error("Could not save invited staff account", databaseError);
    return NextResponse.json({ error: "Could not save the invited staff account. The invitation was cancelled; try again." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  let actor; try { actor = await requireMasterAdmin(); } catch { return NextResponse.json({ error: "Admin access required" }, { status: 403 }); }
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
