import { createClient } from "@supabase/supabase-js";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
async function main() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  const authId = process.env.FARMSETU_BOOTSTRAP_AUTH_ID;
  if (!url || !serviceKey || !authId) throw new Error("Set SUPABASE_URL, SUPABASE_SECRET_KEY, and FARMSETU_BOOTSTRAP_AUTH_ID in the local environment.");
  const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await supabase.auth.admin.getUserById(authId);
  if (error || !data.user?.email || !data.user.email_confirmed_at) throw new Error("The selected Supabase account must exist and have a verified email.");
  const existing = await prisma.user.findUnique({ where: { email: data.user.email.toLowerCase() } });
  if (existing && existing.authId && existing.authId !== authId) throw new Error("That email is already linked to another auth identity.");
  const user = existing
    ? await prisma.user.update({ where: { id: existing.id }, data: { authId, role: "SUPER_ADMIN", active: true } })
    : await prisma.user.create({ data: { authId, email: data.user.email.toLowerCase(), name: String(data.user.user_metadata?.name ?? data.user.email), role: "SUPER_ADMIN" } });
  await prisma.auditLog.create({ data: { actorId: user.id, action: "SUPER_ADMIN_BOOTSTRAPPED", entity: "User", entityId: user.id } });
  console.log(`KhetBazaar Super Admin provisioned for ${user.email}. Remove FARMSETU_BOOTSTRAP_AUTH_ID from your environment.`);
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Admin provisioning failed"); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
