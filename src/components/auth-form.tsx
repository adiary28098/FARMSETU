"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    const endpoint = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(form)) });
    const result = await response.json(); setBusy(false);
    if (!response.ok) { setError(result.error ?? "Request failed"); return; }
    if (mode === "signup") { setNotice(result.message); return; }
    router.push(result.redirect ?? "/account"); router.refresh();
  }
  return <form onSubmit={submit} style={{display:"grid",gap:14,maxWidth:430,margin:"24px auto",textAlign:"left"}}>
    {mode === "signup" && <label>Full name<input required name="name" autoComplete="name" minLength={2} maxLength={100} className="forminput"/></label>}
    <label>{mode === "signup" ? "Account type" : "Sign in to"}<select name="accountType" defaultValue="CUSTOMER" className="forminput"><option value="CUSTOMER">Customer</option>{mode === "login" ? <><option value="VENDOR">Seller</option><option value="DELIVERY_PARTNER">Delivery partner</option><option value="ADMIN">Admin / Master Admin</option></> : <><option value="VENDOR" disabled>Seller (Master Admin provisioned)</option><option value="ADMIN" disabled>Admin (Master Admin only)</option></>}</select></label>
    {mode === "signup" && <small>Seller and administrator access is provisioned by the Master Admin after review.</small>}
    <label>Email<input required name="email" type="email" autoComplete="email" className="forminput"/></label>
    {mode === "signup" && <label>Indian mobile number<input required name="phone" type="tel" autoComplete="tel" placeholder="9876543210" pattern="(\+91)?[6-9][0-9]{9}" className="forminput"/></label>}
    <label>Password<input required name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? 10 : 1} maxLength={128} className="forminput"/></label>
    <button className="primary" disabled={busy}>{busy ? "Please waitâ€¦" : mode === "signup" ? "Create account" : "Sign in"}</button>
    {error && <p role="alert" style={{color:"#a12929"}}>{error}</p>}{notice && <p role="status">{notice}</p>}
    <p>{mode === "signup" ? <>Already registered? <Link href="/login">Sign in</Link></> : <>New to FARMSETU? <Link href="/signup">Create an account</Link> Â· <Link href="/reset-password">Forgot password?</Link></>}</p>
  </form>;
}

