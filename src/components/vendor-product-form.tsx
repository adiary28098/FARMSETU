"use client";

import { FormEvent, useEffect, useState } from "react";
import Image from "next/image";
import type { Category } from "@prisma/client";
import { PRODUCT_IMAGE_MAX_BYTES } from "@/lib/product-images";

type CategoryOption = Pick<Category, "id" | "name">;
type SellerOption = { id: string; storeName: string };

export function VendorProductForm({ admin = false, approvedSellers = null }: { admin?: boolean; approvedSellers?: SellerOption[] | null }) {
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const sellersLoading = admin && approvedSellers === null;

  useEffect(() => {
    let active = true;
    void fetch("/api/categories").then(async response => {
      const body = await response.json().catch(() => null);
      if (!response.ok || !body) throw new Error(body?.error ?? "Could not load product categories.");
      if (active) {
        setCategories(body.categories ?? []);
        setCategoriesLoading(false);
      }
    }).catch(reason => {
      if (active) {
        setError(reason instanceof Error ? reason.message : "Could not load product categories.");
        setCategoriesLoading(false);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!image) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(image);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const fields = new FormData(formElement);
    setError("");
    setMessage("");
    if (image && image.size > PRODUCT_IMAGE_MAX_BYTES) {
      setError("Product images must be 4 MB or smaller.");
      return;
    }
    setBusy(true);
    try {
      const payload = new FormData();
      if (admin) payload.set("sellerId", String(fields.get("sellerId")));
      payload.set("name", String(fields.get("name")));
      payload.set("slug", String(fields.get("slug")));
      payload.set("categoryId", String(fields.get("categoryId")));
      payload.set("description", String(fields.get("description")));
      payload.set("unit", String(fields.get("unit")));
      payload.set("pricePaise", String(Math.round(Number(fields.get("priceRupees")) * 100)));
      payload.set("stock", String(Number(fields.get("stock"))));
      const imageUrl = String(fields.get("imageUrl") ?? "").trim();
      payload.set("imageUrl", imageUrl);
      if (image) payload.set("image", image);

      if (image && imageUrl) {
        setError("Choose an uploaded image or an image URL, not both.");
        return;
      }
      const response = await fetch(admin ? "/api/admin/products" : "/api/vendor/products", { method: "POST", body: payload });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error ?? "Product could not be submitted.");
      setMessage(admin ? "Product published and audit logged." : "Product submitted for moderation.");
      formElement.reset();
      setImage(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Product could not be submitted.");
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={event => void submit(event)} style={{ display: "grid", gap: 12, maxWidth: 620 }}>
    {admin && <label>Approved seller<select className="forminput" name="sellerId" required>
      <option value="">Choose a seller</option>
      {(approvedSellers ?? []).map(seller => <option value={seller.id} key={seller.id}>{seller.storeName}</option>)}
    </select></label>}
    {sellersLoading && <p role="status">Loading verified sellers…</p>}
    {admin && approvedSellers !== null && approvedSellers.length === 0 && <p role="status">No verified sellers are available for product listings. Approve a seller application first.</p>}
    {!categoriesLoading && categories.length === 0 && <p role="status">No active product categories are available.</p>}
    <label>Product name<input className="forminput" name="name" required minLength={2} maxLength={120} /></label>
    <label>Product URL slug<input className="forminput" name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
    <label>Category<select className="forminput" name="categoryId" required>
      <option value="">Choose a category</option>
      {categories.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}
    </select></label>
    <label>Description<textarea className="forminput" name="description" rows={4} required minLength={10} maxLength={3000} /></label>
    <label>Price (₹)<input className="forminput" name="priceRupees" type="number" min="0.01" step="0.01" required /></label>
    <label>Unit (for example kg, 500 g, litre)<input className="forminput" name="unit" required maxLength={30} /></label>
    <label>Available stock<input className="forminput" name="stock" type="number" min="0" max="100000" step="1" required /></label>
    <label>Product photo (optional; JPEG, PNG, or WebP; up to 4 MB)
      <input
        className="forminput"
        name="image"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={event => setImage(event.currentTarget.files?.[0] ?? null)}
      />
    </label>
    {previewUrl && <Image src={previewUrl} alt="Product image preview" width={240} height={160} unoptimized style={{ width: 240, height: 160, objectFit: "cover", borderRadius: 8 }} />}
    <label>Or use a public image URL<input className="forminput" name="imageUrl" type="url" /></label>
    <small>Without a photo, the marketplace uses a default image. Uploaded photos are public on approved listings; do not upload personal or sensitive images.</small>
    <button className="primary" disabled={busy || categoriesLoading || categories.length === 0 || (admin && !approvedSellers?.length)}>{busy ? "Submitting…" : admin ? "Publish product" : "Submit product"}</button>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </form>;
}
