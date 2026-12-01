import Link from "next/link";
import { PasswordResetRequest } from "@/components/account-forms";
export default function ResetPassword(){return <main className="wrap status"><Link href="/login">← Sign in</Link><h1>Reset password</h1><PasswordResetRequest/></main>}
