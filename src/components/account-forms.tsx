"use client";
import { FormEvent, useState } from "react";

export function PasswordResetRequest() {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setError("");
    setBusy(true);
    const form = event.currentTarget;
    const email = new FormData(form).get("email");
    try {
      const response = await fetch("/api/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Could not send a reset link.");
        return;
      }
      setNotice(result.message);
    } catch {
      setError("Could not reach KhetBazaar. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={event => void submit(event)} style={{ maxWidth: 420, margin: "24px auto", display: "grid", gap: 12 }}>
    <label>Email<input className="forminput" type="email" name="email" autoComplete="email" required /></label>
    <button className="primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function PasswordUpdate() {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setError("");
    setBusy(true);
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = fields.get("password");
    const confirmPassword = fields.get("confirmPassword");

    try {
      const response = await fetch("/api/auth/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, confirmPassword }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Password could not be updated.");
        return;
      }
      setNotice(result.message);
      form.reset();
    } catch {
      setError("Could not reach KhetBazaar. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={event => void submit(event)} style={{ maxWidth: 420, display: "grid", gap: 12, marginTop: 16 }}>
    <label>New password<input className="forminput" type="password" name="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
    <label>Confirm new password<input className="forminput" type="password" name="confirmPassword" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
    <button className="primary" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}
