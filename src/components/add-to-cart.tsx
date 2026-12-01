"use client";
import { useState } from "react";
export function AddToCart({ productId }: { productId: string }) {
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/cart", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId, quantity: 1 }) });
      const result = await response.json();
      if (!response.ok) throw new Error(response.status === 403 ? "Sign in as a customer to add items." : result.error ?? "Could not add this item.");
      setMessage("Added to your cart.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not add this item."); }
    finally { setBusy(false); }
  }
  return <div><button className="primary" onClick={add} disabled={busy}>{busy ? "Adding…" : "Add to cart"}</button>{message && <p role="status">{message}</p>}</div>;
}
