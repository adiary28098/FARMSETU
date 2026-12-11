"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { inr } from "@/lib/money";
import { SignOutButton } from "@/components/sign-out-button";
import { MonthlyChart, type MonthlyPoint } from "@/components/monthly-chart";
import { FarmLocationForm } from "@/components/farm-location-form";

type Data = {
  seller: { storeName: string; status: string; productCount: number; orderCount: number; locationName: string | null; locationState: string | null; hasLocation: boolean };
  products: { id: string; name: string; status: string; stock: number; pricePaise: number }[];
  orders: {
    id: string;
    status: string;
    subtotalPaise: number;
    delivery: { id: string; status: string } | null;
    order: { number: string };
    createdAt: string;
  }[];
  payablePaise: number;
  finance: { salesPaise: number; refundsPaise: number; commissionPaise: number; netEarningsPaise: number };
  salesByMonth: MonthlyPoint[];
};

export function VendorDashboard() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const response = await fetch("/api/vendor/dashboard");
    const body = await response.json();
    if (response.ok) setData(body);
    else setError(body.error ?? "Could not load seller dashboard");
  }

  useEffect(() => { void load(); }, []);

  async function updateOrder(id: string, status: string) {
    const response = await fetch(`/api/vendor/orders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const body = await response.json();
    if (!response.ok) setError(body.error);
    else {
      setNotice(`Order moved to ${status.toLowerCase().replaceAll("_", " ")}.`);
      await load();
    }
  }

  async function showPickupCode(id: string) {
    const response = await fetch(`/api/vendor/deliveries/${id}/pickup-code`);
    const body = await response.json();
    if (response.ok) setNotice(`Share pickup code ${body.pickupCode} with the assigned delivery partner.`);
    else setError(body.error);
  }

  async function requestSettlement() {
    if (!data?.payablePaise) return;
    const response = await fetch("/api/vendor/settlements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountPaise: data.payablePaise }),
    });
    const body = await response.json();
    if (!response.ok) setError(body.error);
    else setNotice("Settlement request submitted for finance review.");
    await load();
  }

  const approved = data?.seller.status === "APPROVED";

  return <main className="wrap status" style={{ textAlign: "left" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div>
        <div className="eyebrow">Farmer / seller workspace</div>
        <h1>{data?.seller.storeName ?? "Seller dashboard"}</h1>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Link className="outline" href="/messages">Messages</Link>
        {approved
          ? <Link className="primary" href="/vendor/products/new">Add product</Link>
          : <button className="primary" disabled title="Available after seller verification">Add product</button>}
        <SignOutButton />
      </div>
    </div>
    {error && <p role="alert">{error}{error.includes("Vendor") && <> · <Link href="/login">Sign in</Link></>}</p>}
    {notice && <p role="status">{notice}</p>}
    {data && <>
      <p>Application status: <b>{data.seller.status}</b></p>
      {!approved && <p>Your farm/store needs admin approval before you can list products. Complete your seller profile and upload verification proof in <Link href="/account">account settings</Link> so your application can be reviewed.</p>}
      <FarmLocationForm locationName={data.seller.locationName} locationState={data.seller.locationState} hasLocation={data.seller.hasLocation} />
      <div className="benefit">
        <div><b>Products</b><p>{data.seller.productCount}</p></div>
        <div><b>Orders</b><p>{data.seller.orderCount}</p></div>
        <div>
          <b>Available seller payable</b>
          <p>{inr(data.payablePaise)}</p>
          <button className="outline" disabled={!approved || data.payablePaise <= 0} onClick={() => void requestSettlement()}>
            Request settlement
          </button>
        </div>
      </div>
      <section className="section">
        <h2>Sales and earnings summary</h2>
        <div className="benefit">
          <div><b>Gross sales</b><p>{inr(data.finance.salesPaise)}</p></div>
          <div><b>Refunds</b><p>{inr(data.finance.refundsPaise)}</p></div>
          <div><b>Commission</b><p>{inr(data.finance.commissionPaise)}</p></div>
          <div><b>Net earnings</b><p>{inr(data.finance.netEarningsPaise)}</p></div>
        </div>
        <small>Ledger-based earnings before external operating costs; not accounting profit or tax advice.</small>
      </section>
      <MonthlyChart title="Monthly seller sales" points={data.salesByMonth} />
      <section className="section">
        <h2>Order history</h2>
        {data.orders.length ? data.orders.map(order => <article className="product" key={order.id} style={{ marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <b>{order.order.number}</b>
            <p>{order.status.replaceAll("_", " ")} · {inr(order.subtotalPaise)}</p>
            {order.delivery && <p>Delivery: {order.delivery.status.replaceAll("_", " ")}</p>}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {order.status === "PAYMENT_CONFIRMED" && <button className="outline" onClick={() => void updateOrder(order.id, "PROCESSING")}>Accept &amp; process</button>}
            {order.status === "PROCESSING" && <button className="outline" onClick={() => void updateOrder(order.id, "READY_FOR_PICKUP")}>Ready for pickup</button>}
            {order.delivery && ["ASSIGNED", "ACCEPTED"].includes(order.delivery.status) &&
              <button className="outline" onClick={() => void showPickupCode(order.delivery!.id)}>Pickup code</button>}
          </div>
        </article>) : <div className="empty">No orders for this seller yet.</div>}
      </section>
      <section className="section">
        <h2>Your products</h2>
        {data.products.length ? data.products.map(product => <article className="product" key={product.id} style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
          <span>{product.name} · {product.status}</span>
          <span>{product.stock} in stock · {inr(product.pricePaise)}</span>
        </article>) : <div className="empty">No products listed yet.</div>}
      </section>
    </>}
  </main>;
}
