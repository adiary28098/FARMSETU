"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

type EligibleOrder = { id: string; number: string; createdAt: string };

export function ProductReviewForm({ productId }: { productId: string }) {
  const [orders, setOrders] = useState<EligibleOrder[]>([]);
  const [authenticated, setAuthenticated] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  const loadEligibleOrders = useCallback(async () => {
    try {
      const response = await fetch(`/api/products/${productId}/reviews`);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not check review eligibility.");
      setOrders(body.eligibleOrders);
      setAuthenticated(body.authenticated);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not check review eligibility.");
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => { void loadEligibleOrders(); }, [loadEligibleOrders]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError("");
    setNotice("");
    const form = new FormData(formElement);
    try {
      const response = await fetch(`/api/products/${productId}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: form.get("orderId"),
          rating: Number(form.get("rating")),
          body: form.get("body"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not submit review.");
      setNotice("Thanks for sharing your verified purchase experience.");
      setOrders([]);
      formElement.reset();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit review.");
    }
  }

  return <section className="section">
    <h3>Share your experience</h3>
    {loading && <p role="status">Checking delivered purchases…</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!loading && !orders.length && !notice && <p>Reviews are available after a paid order containing this product is delivered.</p>}
    {!!orders.length && <form onSubmit={submit} style={{ display: "grid", gap: 12, maxWidth: 620 }}>
      <label>Delivered order
        <select className="forminput" name="orderId" required>
          {orders.map(order => <option value={order.id} key={order.id}>{order.number} · {new Date(order.createdAt).toLocaleDateString("en-IN")}</option>)}
        </select>
      </label>
      <label>Rating
        <select className="forminput" name="rating" defaultValue="5">
          {[5, 4, 3, 2, 1].map(rating => <option value={rating} key={rating}>{rating} / 5 stars</option>)}
        </select>
      </label>
      <label>Your review
        <textarea className="forminput" name="body" minLength={5} maxLength={1500} rows={4} required />
      </label>
      <button className="primary">Submit verified review</button>
    </form>}
    {!loading && !orders.length && !notice && !authenticated && <p><Link href="/login">Sign in</Link> to check if you can review this purchase.</p>}
  </section>;
}
