"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

type AccountType = "CUSTOMER" | "VENDOR" | "DELIVERY_PARTNER" | "ADMIN";

export function AuthForm({ mode, initialAccountType = "CUSTOMER" }: { mode: "login" | "signup"; initialAccountType?: "CUSTOMER" | "VENDOR" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [accountType, setAccountType] = useState<AccountType>(initialAccountType);
  const [farmCoordinates, setFarmCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  function selectAccountType(value: string): value is AccountType {
    return value === "CUSTOMER" || value === "VENDOR" || value === "DELIVERY_PARTNER" || value === "ADMIN";
  }

  function chooseFarmLocation() {
    setError("");
    setNotice("");
    if (!navigator.geolocation) {
      setError("Location is not available in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setFarmCoordinates({
          latitude: Math.round(coords.latitude * 1000) / 1000,
          longitude: Math.round(coords.longitude * 1000) / 1000,
        });
        setNotice("Approximate farm location saved for nearby buyers.");
      },
      () => setError("Location was not shared. You can continue without it."),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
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
        body: JSON.stringify({
          ...Object.fromEntries(form),
          ...(farmCoordinates ? { locationLat: farmCoordinates.latitude, locationLng: farmCoordinates.longitude } : {}),
        }),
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
    <label>{mode === "signup" ? "Account type" : "Sign in to"}<select name="accountType" value={accountType} onChange={event => { if (selectAccountType(event.target.value)) setAccountType(event.target.value); }} className="forminput"><option value="CUSTOMER">Customer</option>{mode === "login" ? <><option value="VENDOR">Seller / farmer</option><option value="DELIVERY_PARTNER">Delivery partner</option><option value="ADMIN">Admin / Super Admin</option></> : <option value="VENDOR">Farmer / seller</option>}</select></label>
    {mode === "signup" && accountType === "VENDOR" && <>
      <p>Seller details are optional now. You can complete them from your account after signing up.</p>
      <label>Farm or store name (optional)<input name="storeName" minLength={2} maxLength={100} autoComplete="organization" className="forminput"/></label>
      <label>Store web address (optional)<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} placeholder="green-valley-farms" className="forminput"/><small>Use lowercase letters, numbers, and hyphens.</small></label>
      <label>Website (optional)<input name="website" type="url" maxLength={2048} placeholder="https://example.com" className="forminput"/></label>
      <label>Tell buyers about your farm or products (optional)<textarea name="description" maxLength={2000} rows={4} className="forminput"/></label>
      <label>Village or district (optional)<input name="locationName" maxLength={120} className="forminput"/></label>
      <label>State (optional)<input name="locationState" maxLength={80} className="forminput"/></label>
      <div>
        <button className="outline" type="button" onClick={chooseFarmLocation}>Share approximate farm location</button>
        {farmCoordinates && <p role="status">Location saved (approx. {farmCoordinates.latitude.toFixed(3)}, {farmCoordinates.longitude.toFixed(3)}).</p>}
      </div>
      <small>Your seller profile will be reviewed before products can be listed.</small>
    </>}
    <label>Email<input required name="email" type="email" autoComplete="email" className="forminput"/></label>
    {mode === "signup" && <label>Indian mobile number (optional)<input name="phone" type="tel" autoComplete="tel" placeholder="9876543210" pattern="(\+91)?[6-9][0-9]{9}" className="forminput"/></label>}
    <label>Password<input required name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? 10 : 1} maxLength={128} className="forminput"/></label>
    <button className="primary" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? accountType === "VENDOR" ? "Create farmer / seller account" : "Create account" : "Sign in"}</button>
    {error && <p role="alert" style={{color:"#a12929"}}>{error}</p>}{notice && <p role="status">{notice}</p>}
    <p>{mode === "signup" ? <>Already registered? <Link href="/login">Sign in</Link></> : <>New to KhetBazaar? <Link href="/signup">Create an account</Link> · <Link href="/reset-password">Forgot password?</Link></>}</p>
  </form>;
}

