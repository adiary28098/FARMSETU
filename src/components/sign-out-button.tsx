"use client";

import { useState } from "react";

export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not sign out");
      window.location.assign("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign out");
      setBusy(false);
    }
  }

  return <span>
    <button className="outline" type="button" onClick={() => void signOut()} disabled={busy}>
      {busy ? "Signing out…" : "Sign out"}
    </button>
    {error && <span role="alert" style={{ display: "block", color: "#a12929" }}>{error}</span>}
  </span>;
}
