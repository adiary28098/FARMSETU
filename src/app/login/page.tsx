import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <main className="wrap status auth-page">
    <Link href="/">Back to KhetBazaar</Link>
    <div className="eyebrow">Welcome back</div>
    <h1>Sign in</h1>
    <p>Sign in to your account. New sellers can submit an application, which an admin must approve before selling.</p>
    {error === "verification" && <p role="alert">That sign-in link is invalid or expired. Try signing in again or request a password reset.</p>}
    <AuthForm mode="login"/>
  </main>;
}

