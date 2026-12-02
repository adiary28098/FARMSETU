import Link from "next/link";
import { SellForm } from "@/components/sell-form";
export default function Sell(){return <main className="wrap status"><Link href="/">← FARMSETU</Link><h1>Grow your reach with FARMSETU</h1><p>Register your farm or seller account, manage product listings, and receive marketplace orders.</p><p>New to FARMSETU? <Link href="/signup?type=VENDOR">Create a farmer / seller account</Link>.</p><p>Already have an account? <Link href="/login">Sign in to your seller workspace</Link>. Existing customers can apply below.</p><SellForm/></main>}
