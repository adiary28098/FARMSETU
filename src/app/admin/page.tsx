import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/admin-dashboard";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canAccessWorkspace } from "@/lib/roles";

export default async function Admin() {
  const user = await currentUser();
  if (!user?.active) redirect("/login");

  if (!canAccessWorkspace(user.role, [], "ADMIN")) {
    const grants = await db.userRoleGrant.findMany({
      where: { userId: user.id },
      select: { role: true },
    });
    if (!canAccessWorkspace(user.role, grants.map(({ role }) => role), "ADMIN")) {
      redirect("/account");
    }
  }

  return <AdminDashboard />;
}
