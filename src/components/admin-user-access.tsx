"use client";

import { FormEvent, useEffect, useState } from "react";
import { STAFF_ROLES } from "@/lib/roles";

const roles = STAFF_ROLES;

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  roleGrants: { id: string; role: string }[];
};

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
      <h2>Staff access</h2>
      {loading
        ? <p role="status">Loading access controls…</p>
        : error && <p role="alert">{error}</p>}
    </section>;
  }

  return <section className="section">
    <h2>Staff access</h2>
    <p>Invite a new staff member or grant another permission to an existing account. Staff cannot receive admin-owner access; every change is audit logged.</p>
    <form onSubmit={event => void grant(event)} style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 760, marginBottom: 18 }}>
      <input className="forminput" type="text" name="name" placeholder="Staff member name" minLength={2} maxLength={100} required />
      <input className="forminput" type="email" name="email" placeholder="Staff member email" required />
      <select className="forminput" name="role" defaultValue="OPERATIONS_ADMIN">
        {roles.map(role => <option key={role} value={role}>{role.replaceAll("_", " ")}</option>)}
      </select>
      <button className="primary" disabled={busy}>Invite / grant role</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {users.map(user => <article className="product" key={user.id} style={{ marginBottom: 8 }}>
      <b>{user.name} · {user.email}</b>
      <p>Primary: {user.role.replaceAll("_", " ")}</p>
      {user.roleGrants.filter(grant => roles.some(role => role === grant.role)).map(grant =>
        <p key={grant.id}>
          {grant.role.replaceAll("_", " ")}{" "}
          <button className="outline" type="button" disabled={busy} onClick={() => void revoke(grant.id)}>Revoke</button>
        </p>)}
    </article>)}
  </section>;
}
