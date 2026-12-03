"use client";

import { FormEvent, useState } from "react";

export type SellerProfile = {
  storeName: string;
  slug: string;
  description: string;
  website: string | null;
  locationName: string | null;
  locationState: string | null;
  status: string;
  verificationSubmittedAt: string | null;
  hasVerificationDocument: boolean;
};

export function SellerProfileForm({ initialSeller }: { initialSeller: SellerProfile }) {
  const [seller, setSeller] = useState(initialSeller);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const response = await fetch("/api/vendor/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save seller profile.");
      setSeller(current => ({ ...current, ...body.seller }));
      setNotice("Seller profile saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save seller profile.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadProof(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const response = await fetch("/api/vendor/verification-document", { method: "POST", body: form });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not upload verification proof.");
      setSeller(current => ({ ...current, hasVerificationDocument: true, verificationSubmittedAt: body.submittedAt }));
      formElement.reset();
      setNotice(body.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not upload verification proof.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="section">
    <h2>Seller profile &amp; verification</h2>
    <p>Application status: <b>{seller.status.replaceAll("_", " ")}</b></p>
    <form onSubmit={event => void saveProfile(event)} style={{ display: "grid", gap: 12, maxWidth: 560 }}>
      <label>Farm or store name<input className="forminput" name="storeName" minLength={2} maxLength={100} defaultValue={seller.storeName} required /></label>
      <label>Store web address<input className="forminput" name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} defaultValue={seller.slug} required /><small>Use lowercase letters, numbers, and hyphens.</small></label>
      <label>Website (optional)<input className="forminput" name="website" type="url" maxLength={2048} defaultValue={seller.website ?? ""} placeholder="https://example.com" /></label>
      <label>About your farm or products (optional)<textarea className="forminput" name="description" maxLength={2000} rows={4} defaultValue={seller.description} /></label>
      <label>Village or district (optional)<input className="forminput" name="locationName" maxLength={120} defaultValue={seller.locationName ?? ""} /></label>
      <label>State (optional)<input className="forminput" name="locationState" maxLength={80} defaultValue={seller.locationState ?? ""} /></label>
      <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save seller profile"}</button>
    </form>

    {seller.status === "APPROVED"
      ? <p role="status">Seller identity verified. Your uploaded proof was deleted after review.</p>
      : <div style={{ marginTop: 24, maxWidth: 560 }}>
          <h3>Identity proof</h3>
          <p>Upload one valid proof document (a masked Aadhaar copy where available, or another accepted identity/business proof) as a PDF, JPEG, PNG, or WebP, up to 5 MB. Do not enter or send an Aadhaar number separately. The file is private, reviewed by authorized verifiers, and deleted after the review decision.</p>
          {seller.hasVerificationDocument && <p role="status">Proof received{seller.verificationSubmittedAt ? ` on ${new Date(seller.verificationSubmittedAt).toLocaleString("en-IN")}` : ""}. Your application is awaiting review.</p>}
          <form onSubmit={event => void uploadProof(event)} style={{ display: "grid", gap: 12 }}>
            <label>Choose proof document<input className="forminput" name="document" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" required /></label>
            <label><input name="confirmUse" type="checkbox" required /> I am authorized to share this document for seller verification.</label>
            <button className="outline" disabled={busy || seller.status === "SUSPENDED"}>{busy ? "Uploading…" : seller.hasVerificationDocument ? "Replace proof document" : "Upload proof securely"}</button>
          </form>
        </div>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
