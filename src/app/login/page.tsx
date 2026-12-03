import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
export default function Login(){return <main className="wrap status"><Link href="/">â† KhetBazaar</Link><h1>Sign in</h1><p>Select the workspace for a role already assigned to your account.</p><AuthForm mode="login"/></main>}

