import Link from "next/link";
import { PasswordUpdate } from "@/components/account-forms";
export default function UpdatePassword(){return <main className="wrap status"><Link href="/login">← Sign in</Link><h1>Choose a new password</h1><PasswordUpdate/></main>}
