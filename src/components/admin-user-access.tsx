"use client";

import { FormEvent, useEffect, useState } from "react";

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  roleGrants: { id: string; role: string }[];
};

const roles = [
  "ADMIN",
  "OPERATIONS_ADMIN",
  "FINANCE_ADMIN",
  "SUPPORT_ADMIN",
  "MARKETING_ADMIN",
  "PRODUCT_MODERATOR",
  "SELLER_VERIFICATION",
  "CONTENT_MANAGER",
];

export function AdminUserAccess() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/users/roles");
      const body = await response.json();
      if (!response.ok) {
        setAllowed(false);
        setError(body.error ?? "Could not load staff access.");
        return;
      }
      setUsers(body.users);
      setAllowed(true);
      setError("");
    } catch {
      setAllowed(false);
      setError("Could not reach staff access controls. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const form = new FormData(formElement);
      const response = await fetch("/api/admin/users/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error ?? "Could not grant staff access.");
        return;
      }
      setMessage(body.message);
      formElement.reset();
      await load();
    } catch {
      setError("Could not reach staff access controls. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(grantId: string) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch("/api/admin/users/roles", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grantId }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error ?? "Could not revoke staff access.");
        return;
      }
      setMessage(body.message);
      await load();
    } catch {
      setError("Could not reach staff access controls. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) {
    return <section className="section">
      <h2>Super Admin staff access</h2>
      {loading
        ? <p role="status">Loading access controls…</p>
        : error && <p role="alert">{error}</p>}
    </section>;
  }

  return <section className="section">
    <h2>Super Admin staff access</h2>
    <p>Grant or revoke staff roles for registered users. Super Admin access cannot be granted here; every change is audit logged.</p>
    <form onSubmit={event => void grant(event)} style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 760, marginBottom: 18 }}>
      <input className="forminput" type="email" name="email" placeholder="Registered user email" required />
      <select className="forminput" name="role" defaultValue="ADMIN">
        {roles.map(role => <option key={role} value={role}>{role.replaceAll("_", " ")}</option>)}
      </select>
      <button className="primary" disabled={busy}>Grant role</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {users.map(user => <article className="product" key={user.id} style={{ marginBottom: 8 }}>
      <b>{user.name} · {user.email}</b>
      <p>Primary: {user.role.replaceAll("_", " ")}</p>
      {user.roleGrants.filter(grant => roles.includes(grant.role)).map(grant =>
        <p key={grant.id}>
          {grant.role.replaceAll("_", " ")}{" "}
          <button className="outline" type="button" disabled={busy} onClick={() => void revoke(grant.id)}>Revoke</button>
        </p>)}
    </article>)}
  </section>;
}
