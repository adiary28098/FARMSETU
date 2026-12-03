import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
export default async function Signup({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  const initialAccountType = type === "VENDOR" ? "VENDOR" : "CUSTOMER";
  return <main className="wrap status auth-page"><Link href="/">Back to KhetBazaar</Link><div className="eyebrow">Join the marketplace</div><h1>Create your account</h1><p>Shop as a customer or register your farm/store to sell directly to buyers.</p><AuthForm mode="signup" initialAccountType={initialAccountType}/></main>;
}

