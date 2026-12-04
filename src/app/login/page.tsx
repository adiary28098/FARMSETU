import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <main className="wrap status auth-page">
    <Link href="/">Back to KhetBazaar</Link>
    <div className="eyebrow">Welcome back</div>
    <h1>Sign in</h1>
    <p>Choose the workspace for a role already assigned to your account.</p>
    {error === "verification" && <p role="alert">That confirmation link is invalid or expired. Request a new one by submitting your details again from Create an account.</p>}
    <AuthForm mode="login"/>
  </main>;
}

