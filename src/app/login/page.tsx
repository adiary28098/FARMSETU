import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
export default function Login(){return <main className="wrap status auth-page"><Link href="/">Back to KhetBazaar</Link><div className="eyebrow">Welcome back</div><h1>Sign in</h1><p>Choose the workspace for a role already assigned to your account.</p><AuthForm mode="login"/></main>}

