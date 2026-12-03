"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";

type Thread = {
  id: string;
  customer: { id: string; name: string };
  seller: { id: string; storeName: string; userId: string };
  product: { id: string; name: string; slug: string };
  messages: { id: string; body: string; createdAt: string; sender: { id: string; name: string } }[];
};

export function MessageThread({ conversationId }: { conversationId: string }) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [viewerId, setViewerId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/api/messages/${conversationId}`, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "Could not load conversation.");
    setThread(body.conversation);
    setViewerId(body.viewerId);
    setError("");
  }, [conversationId]);

  useEffect(() => {
    void load().catch(reason => setError(reason instanceof Error ? reason.message : "Could not load conversation."));
    const interval = window.setInterval(() => {
      void load().catch(reason => setError(reason instanceof Error ? reason.message : "Could not refresh conversation."));
    }, 5_000);
    return () => window.clearInterval(interval);
  }, [load]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [thread?.messages.length]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`/api/messages/${conversationId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: form.get("body") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not send message.");
      formElement.reset();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send message.");
    } finally {
      setBusy(false);
    }
  }

  const isSeller = thread?.seller.userId === viewerId;
  return <main className="wrap status" style={{ textAlign: "left" }}>
    <Link href="/messages">← All messages</Link>
    {thread && <>
      <div className="eyebrow">{isSeller ? "Buyer conversation" : "Seller conversation"}</div>
      <h1>{thread.product.name}</h1>
      <p>{isSeller ? `Buyer: ${thread.customer.name}` : `Seller: ${thread.seller.storeName}`}</p>
      <p><Link href={`/products/${thread.product.slug}`}>View product</Link></p>
      <section aria-label="Conversation messages" aria-live="polite" style={{ display: "grid", gap: 10, maxWidth: 760 }}>
        {thread.messages.map(message => <article className="product" key={message.id}>
          <b>{message.sender.id === viewerId ? "You" : message.sender.name}</b>
          <p style={{ whiteSpace: "pre-wrap" }}>{message.body}</p>
          <small>{new Date(message.createdAt).toLocaleString("en-IN")}</small>
        </article>)}
        <div ref={messagesEndRef} />
      </section>
      <form onSubmit={send} style={{ display: "grid", gap: 12, maxWidth: 760, marginTop: 18 }}>
        <label>Reply
          <textarea className="forminput" name="body" minLength={1} maxLength={2000} rows={4} required />
        </label>
        <button className="primary" disabled={busy}>{busy ? "Sending…" : "Send message"}</button>
      </form>
    </>}
    {error && <p role="alert">{error}</p>}
  </main>;
}
