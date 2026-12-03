import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { PasswordUpdate } from "@/components/account-forms";
export default async function UpdatePassword() {
  const user = await currentUser();
  if (!user?.active) redirect("/login");
  return <main className="wrap status"><Link href="/account">← Account settings</Link><h1>Set or change your password</h1><p>Choose a password with at least 10 characters.</p><PasswordUpdate /></main>;
}
