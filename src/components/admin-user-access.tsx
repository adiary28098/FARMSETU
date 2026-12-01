"use client";
import { FormEvent, useEffect, useState } from "react";

type UserRow = { id: string; name: string; email: string; role: string; roleGrants: { id: string; role: string }[] };
const roles = ["ADMIN", "OPERATIONS_ADMIN", "FINANCE_ADMIN", "SUPPORT_ADMIN", "MARKETING_ADMIN", "PRODUCT_MODERATOR", "SELLER_VERIFICATION", "CONTENT_MANAGER"];

export function AdminUserAccess() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [allowed, setAllowed] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function load() {
    const response = await fetch("/api/admin/users/roles");
    const body = await response.json();
    if (response.ok) { setUsers(body.users); setAllowed(true); }
  }
  useEffect(() => { void load(); }, []);
  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/admin/users/roles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(form)) });
    const body = await response.json();
    if (!response.ok) { setError(body.error); return; }
    setMessage(body.message); event.currentTarget.reset(); await load();
  }
  async function revoke(grantId: string) {
    const response = await fetch("/api/admin/users/roles", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ grantId }) });
    const body = await response.json();
    if (!response.ok) setError(body.error); else { setMessage(body.message); await load(); }
  }
  if (!allowed) return null;
  return <section className="section"><h2>Master Admin: staff access</h2><p>Grant or revoke staff roles for registered users. Super Admin access cannot be granted here; every change is audit logged.</p>
    <form onSubmit={grant} style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 760, marginBottom: 18 }}><input className="forminput" type="email" name="email" placeholder="Registered user email" required/><select className="forminput" name="role" defaultValue="ADMIN">{roles.map(role => <option key={role}>{role}</option>)}</select><button className="primary">Grant role</button></form>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    {users.map(user => <article className="product" key={user.id} style={{ marginBottom: 8 }}><b>{user.name} Â· {user.email}</b><p>Primary: {user.role}</p>{user.roleGrants.filter(grant => roles.includes(grant.role)).map(grant => <p key={grant.id}>{grant.role} <button className="outline" onClick={() => void revoke(grant.id)}>Revoke</button></p>)}</article>)}
  </section>;
}

