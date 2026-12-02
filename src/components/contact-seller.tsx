"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function ContactSeller({ productId, signedIn }: { productId: string; signedIn: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, body: form.get("body") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not contact seller.");
      router.push(`/messages/${result.conversationId}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not contact seller.");
      setBusy(false);
    }
  }

  return <section className="section">
    <h2>Ask the seller</h2>
    <p>Message the seller directly about availability, harvest timing, or this product.</p>
    {signedIn
      ? <form onSubmit={submit} style={{ display: "grid", gap: 12, maxWidth: 620 }}>
          <label>Your message
            <textarea className="forminput" name="body" minLength={2} maxLength={2000} rows={4} required />
          </label>
          <button className="primary" disabled={busy}>{busy ? "Sending…" : "Message seller"}</button>
          {error && <p role="alert">{error}</p>}
        </form>
      : <p><Link className="primary" href="/login">Sign in to message the seller</Link></p>}
  </section>;
}
