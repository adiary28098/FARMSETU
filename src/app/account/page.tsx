"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { MonthlyChart, type MonthlyPoint } from "@/components/monthly-chart";
import { SignOutButton } from "@/components/sign-out-button";
import { SellerProfileForm, type SellerProfile } from "@/components/seller-profile-form";
import { PasswordUpdate } from "@/components/account-forms";

type Profile = { name: string; email: string; phone: string | null; role: string; roles: string[]; seller: SellerProfile | null };

export default function Account() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [purchases, setPurchases] = useState<MonthlyPoint[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch("/api/account/profile").then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setProfile(body.profile);
      if (body.profile.roles.includes("CUSTOMER")) {
        const analytics = await fetch("/api/account/analytics");
        const chart = await analytics.json();
        if (!analytics.ok) throw new Error(chart.error ?? "Could not load purchase history.");
        setPurchases(chart.purchases);
      }
    }).catch(reason => setError(reason instanceof Error ? reason.message : "Could not load account."));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save profile.");
      setProfile(current => current ? { ...current, ...body.profile, roles: current.roles } : { ...body.profile, roles: [body.profile.role], seller: null });
      setMessage("Profile saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  }

  async function requestDeletion() {
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/account/deletion-request", { method: "POST" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not request account deletion.");
      setMessage(body.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not request account deletion.");
    }
  }

  const adminRoles = ["OPERATIONS_ADMIN", "FINANCE_ADMIN", "SUPPORT_ADMIN", "MARKETING_ADMIN", "PRODUCT_MODERATOR", "SELLER_VERIFICATION", "CONTENT_MANAGER"];

  return <main className="wrap status" style={{ textAlign: "left" }}>
    <Link href="/">← KhetBazaar</Link>
    <h1>Account settings</h1>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {profile && <>
      <p>{profile.email} · {profile.role.replaceAll("_", " ")}</p>
      <form onSubmit={event => void save(event)} style={{ display: "grid", gap: 12, maxWidth: 480 }}>
        <label>Name<input className="forminput" name="name" defaultValue={profile.name} minLength={2} maxLength={100} required /></label>
        <label>Indian phone (optional)<input className="forminput" name="phone" type="tel" pattern="(\+91)?[6-9][0-9]{9}" defaultValue={profile.phone ?? ""} /></label>
        <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
      </form>
      <section className="section">
        <h2>Password and security</h2>
        <p>Change your password here. If you cannot sign in, request a reset link from the sign-in page.</p>
        <PasswordUpdate />
      </section>
      {profile.seller && <SellerProfileForm initialSeller={profile.seller} />}
      <p style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
        <Link href="/messages">Messages</Link>
        <Link href="/account/addresses">Saved addresses</Link>
        {profile.roles.includes("CUSTOMER") && <Link href="/orders">Your orders</Link>}
        {profile.roles.includes("VENDOR") && <Link href="/vendor">Seller workspace</Link>}
        {profile.roles.includes("DELIVERY_PARTNER") && <Link href="/delivery">Delivery workspace</Link>}
        {(profile.role === "ADMIN" || profile.role === "SUPER_ADMIN" || profile.roles.some(role => adminRoles.includes(role))) && <Link href="/admin">Admin workspace</Link>}
      </p>
      {purchases.length > 0 && <MonthlyChart title="Monthly purchases" points={purchases} />}
      <SignOutButton />
      <section className="section">
        <h2>Account deletion</h2>
        <p>Request removal of your account. Records that must be retained for legal or financial purposes are handled through review.</p>
        <button className="outline" type="button" onClick={() => void requestDeletion()}>Request account deletion</button>
      </section>
    </>}
  </main>;
}
