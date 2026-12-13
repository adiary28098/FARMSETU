"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

type AccountType = "CUSTOMER" | "VENDOR" | "DELIVERY_PARTNER" | "ADMIN" | "STAFF";

export function AuthForm({ mode, initialAccountType = "CUSTOMER" }: { mode: "login" | "signup"; initialAccountType?: "CUSTOMER" | "VENDOR" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [accountType, setAccountType] = useState<AccountType>(initialAccountType);
  function selectAccountType(value: string): value is AccountType {
    return value === "CUSTOMER" || value === "VENDOR" || value === "DELIVERY_PARTNER" || value === "ADMIN" || value === "STAFF";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice(""); setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const endpoint = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Request failed"); return; }
      if (mode === "signup" && result.redirect) { router.push(result.redirect); router.refresh(); return; }
      if (mode === "signup") { setNotice(result.message); formElement.reset(); return; }
      router.push(result.redirect ?? "/account"); router.refresh();
    } catch {
      setError("Could not reach KhetBazaar. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={submit} className="auth-form">
    {mode === "signup" && <label>Full name<input required name="name" autoComplete="name" minLength={2} maxLength={100} className="forminput"/></label>}
    <label>{mode === "signup" ? "Account type" : "Sign in to"}<select name="accountType" value={accountType} onChange={event => { if (selectAccountType(event.target.value)) setAccountType(event.target.value); }} className="forminput"><option value="CUSTOMER">Customer</option>{mode === "login" ? <><option value="VENDOR">Seller</option><option value="ADMIN">Admin</option><option value="STAFF">Staff</option><option value="DELIVERY_PARTNER">Delivery partner</option></> : <option value="VENDOR">Seller</option>}</select></label>
    {mode === "signup" && accountType === "VENDOR" && <p>We’ll create your pending seller application. Complete your profile and upload verification proof from account settings; an admin must approve it before you can sell.</p>}
    <label>Email<input required name="email" type="email" autoComplete="email" className="forminput"/></label>
    {mode === "signup" && <label>Indian mobile number (optional)<input name="phone" type="tel" autoComplete="tel" placeholder="9876543210" pattern="(\+91)?[6-9][0-9]{9}" className="forminput"/></label>}
    <label>Password<input required name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? 10 : 1} maxLength={128} className="forminput"/></label>
    <button className="primary" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? accountType === "VENDOR" ? "Create farmer / seller account" : "Create account" : "Sign in"}</button>
    {error && <p role="alert" style={{color:"#a12929"}}>{error}</p>}{notice && <p role="status">{notice}</p>}
    <p>{mode === "signup" ? <>Already registered? <Link href="/login">Sign in</Link></> : <>New to KhetBazaar? <Link href="/signup">Create an account</Link> · <Link href="/reset-password">Forgot password?</Link>{accountType === "VENDOR" && <> · <Link href="/sell">Apply to sell</Link></>}</>}</p>
  </form>;
}

