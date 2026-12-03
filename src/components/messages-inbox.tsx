"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Conversation = {
  id: string;
  customer: { id: string; name: string };
  seller: { id: string; storeName: string; userId: string };
  product: { id: string; name: string; slug: string };
  messages: { body: string; createdAt: string }[];
  updatedAt: string;
};

export function MessagesInbox() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const response = await fetch("/api/messages", { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Could not load messages.");
        setConversations(body.conversations);
        setError("");
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not load messages.");
      }
    }
    void load();
    const interval = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(interval);
  }, []);

  return <main className="wrap status" style={{ textAlign: "left" }}>
    <Link href="/account">← Account</Link>
    <h1>Messages</h1>
    <p>Keep product questions and seller replies together.</p>
    {error && <p role="alert">{error}</p>}
    {conversations.length ? conversations.map(conversation => <Link className="product" href={`/messages/${conversation.id}`} key={conversation.id} style={{ display: "block", marginBottom: 10 }}>
      <b>{conversation.product.name}</b>
      <p>{conversation.seller.storeName} · Buyer: {conversation.customer.name}</p>
      <p>{conversation.messages[0]?.body ?? "No messages yet"}</p>
      <small>Updated {new Date(conversation.updatedAt).toLocaleString("en-IN")}</small>
    </Link>) : !error && <div className="empty">No conversations yet. Open a product and message its seller to get started.</div>}
  </main>;
}
