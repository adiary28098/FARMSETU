"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { inr } from "@/lib/money";

type Product = {
  id: string;
  name: string;
  slug: string;
  unit: string;
  pricePaise: number;
  stock: number;
  imageUrl: string | null;
  sellerName: string;
  sellerSlug: string;
  locationName: string | null;
  locationState: string | null;
  distanceKm: number;
};

export function NearbyProducts({ query }: { query: { q?: string; category?: string } }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function findNearby() {
    setError("");
    setBusy(true);
    if (!navigator.geolocation) {
      setError("Location is not available in this browser.");
      setBusy(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const response = await fetch("/api/products/nearby", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ latitude: coords.latitude, longitude: coords.longitude, radiusKm: 50, ...query }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Could not find nearby products.");
        setProducts(body.products);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not find nearby products.");
      } finally {
        setBusy(false);
      }
    }, () => {
      setError("Location permission was not granted. You can browse all products instead.");
      setBusy(false);
    }, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 });
  }

  return <section className="section" aria-labelledby="nearby-heading">
    <div className="sectionhead">
      <div>
        <div className="eyebrow">Local discovery</div>
        <h2 id="nearby-heading">Products near me</h2>
        <p>Find products within 50 km. Your location is only used for this search.</p>
      </div>
      <button className="outline" type="button" onClick={findNearby} disabled={busy}>
        {busy ? "Finding nearby farms…" : "Use my location"}
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {products && <div className="products">
      {products.length ? products.map(product => <Link className="product" href={`/products/${product.slug}`} key={product.id}>
        <div className="productimg">{product.imageUrl
          ? <Image src={product.imageUrl} alt={product.name} width={300} height={150} unoptimized style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <Image src="/fresh-harvest.svg" alt="Illustration of fresh farm produce" width={300} height={150} style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
        </div>
        <h3>{product.name}</h3>
        <small>{product.sellerName} · {product.locationName ? `${product.locationName}, ` : ""}{product.locationState ?? "Nearby"} · {product.distanceKm.toFixed(1)} km</small>
        <div className="productfoot"><b>{inr(product.pricePaise)} / {product.unit}</b><span>{product.stock} available</span></div>
      </Link>) : <div className="empty">No listed products with a shared farm location were found within 50 km.</div>}
    </div>}
  </section>;
}
