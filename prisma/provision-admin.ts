
import { createClient } from "@supabase/supabase-js";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // 1. Read environment variables
  const url =
    process.env.SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const serviceKey =
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  const authId = process.env.FARMSETU_BOOTSTRAP_AUTH_ID;

  if (!url || !serviceKey || !authId) {
    throw new Error(
      "Set SUPABASE_URL, SUPABASE_SECRET_KEY, and FARMSETU_BOOTSTRAP_AUTH_ID in the local environment."
    );
  }

  // 2. Connect to Supabase Auth
  const supabase = createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // 3. Verify the Supabase Auth account
  const { data, error } =
    await supabase.auth.admin.getUserById(authId);

  if (
    error ||
    !data.user?.email ||
    !data.user.email_confirmed_at
  ) {
    throw new Error(
      "The selected Supabase account must exist and have a verified email."
    );
  }

  const email = data.user.email.toLowerCase();

  // 4. Find the existing application user by email
  const existing = await prisma.user.findUnique({
    where: { email },
  });

  const existingAdmins = await prisma.user.findMany({
    where: { active: true, role: { in: ["ADMIN", "SUPER_ADMIN"] } },
    select: { id: true },
  });
  if (existingAdmins.some(admin => admin.id !== existing?.id)) {
    throw new Error("An active admin account already exists; refusing to provision a second admin.");
  }

  // 5. Ensure this Auth UID is not linked to another user
  const authOwner = await prisma.user.findUnique({
    where: { authId },
  });

  if (authOwner && authOwner.email.toLowerCase() !== email) {
    throw new Error(
      "This Supabase Auth UID is already linked to another application user."
    );
  }

  // 6. Update the existing user or create a new one
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          authId,
          role: "ADMIN",
          active: true,
        },
      })
    : await prisma.user.create({
        data: {
          authId,
          email,
          name: String(
            data.user.user_metadata?.name ?? data.user.email
          ),
          role: "ADMIN",
          active: true,
        },
      });

  // 7. Record the provisioning event
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "ADMIN_BOOTSTRAPPED",
      entity: "User",
      entityId: user.id,
    },
  });

  console.log(
    `KhetBazaar admin provisioned for ${user.email}.`
  );
  console.log(
    "Remove FARMSETU_BOOTSTRAP_AUTH_ID from your environment after provisioning."
  );
}

main()
  .catch((error) => {
    console.error(
      error instanceof Error
        ? error.message
        : "Admin provisioning failed"
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
