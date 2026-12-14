import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/admin-dashboard";
import { currentUser } from "@/lib/auth";
import { isPrimaryAdmin } from "@/lib/roles";

export default async function Admin() {
  const user = await currentUser();
  if (!user?.active) redirect("/login");

  if (!isPrimaryAdmin(user)) redirect("/account");

  return <AdminDashboard />;
}
