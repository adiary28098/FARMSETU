import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
export default function Signup(){return <main className="wrap status"><Link href="/">â† FARMSETU</Link><h1>Create your account</h1><p>New registrations start as customer accounts. Seller applications and staff access are reviewed and provisioned separately.</p><AuthForm mode="signup"/></main>}

