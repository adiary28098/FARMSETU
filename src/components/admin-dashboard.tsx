"use client";
import Image from "next/image";
import { FormEvent,useEffect,useState } from "react";
import { inr } from "@/lib/money";
import { AdminDeliveryQueue } from "@/components/admin-delivery-queue";
import { AdminFinanceQueue } from "@/components/admin-finance-queue";
import { AdminCoupons } from "@/components/admin-coupons";
import { AdminPrivacyQueue } from "@/components/admin-privacy-queue";
import { VendorProductForm } from "@/components/vendor-product-form";
import { SignOutButton } from "@/components/sign-out-button";
type Setting={commissionBps:number;deliveryFeePaise:number;freeDeliveryThresholdPaise:number;minimumOrderPaise:number;taxBps:number;maintenanceMode:boolean};

export function AdminDashboard() {
  const [metrics, setMetrics] = useState<Record<string, number> | null>(null);
  const [sellers, setSellers] = useState<{
    id: string;
    storeName: string;
    slug: string;
    description: string;
    website: string | null;
    locationName: string | null;
    locationState: string | null;
    status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
    verifiedAt: string | null;
    hasVerificationDocument: boolean;
    verificationSubmittedAt: string | null;
    user: { name: string; email: string; phone: string | null };
  }[]>([]);
  const [products, setProducts] = useState<{
    id: string;
    name: string;
    imageUrl: string | null;
    seller: { storeName: string };
    category: { name: string };
  }[]>([]);
  const [sellerApplicationsLoaded, setSellerApplicationsLoaded] = useState(false);
  const [sellerApplicationsError, setSellerApplicationsError] = useState("");
  const [approvedSellers, setApprovedSellers] = useState<{ id: string; storeName: string }[] | null>(null);
  const [settings, setSettings] = useState<Setting | null>(null);
  const [metricsError, setMetricsError] = useState("");
  const [productAccessError, setProductAccessError] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError("");
    setMetricsError("");
    setSellerApplicationsError("");
    setProductAccessError("");
    setSettingsError("");
    try {
      const response = await fetch("/api/admin/overview", { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) {
        const message = data?.error ?? "Could not load admin data.";
        setError(message);
        setMetricsError(message);
        setSellerApplicationsError(message);
        setProductAccessError(message);
        setSettingsError(message);
        setSellerApplicationsLoaded(true);
        return;
      }

      setMetrics(data.metrics);
      setMetricsError("");
      setSellers(data.sellers ?? []);
      setSellerApplicationsError("");
      setSellerApplicationsLoaded(true);
      setProducts(data.products ?? []);
      setApprovedSellers(data.approvedSellers ?? []);
      setProductAccessError("");
      setSettings(data.settings);
      setSettingsError("");
    } catch {
      const message = "Could not reach the server to load admin data.";
      setError(message);
      setMetricsError(message);
      setSellerApplicationsError(message);
      setProductAccessError(message);
      setSettingsError(message);
      setSellerApplicationsLoaded(true);
    } finally {
      setLoading(false);
    }
  }
useEffect(()=>{void load();},[]);async function moderate(path:string,status:string){try{const r=await fetch(path,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status,reason:status.toLowerCase().replaceAll("_"," ")+" after admin review"})});const d=await r.json().catch(()=>null);if(!r.ok)setError(d?.error??"Review failed");else{setNotice("Review saved and audit logged.");await load();}}catch{setError("Could not reach the server to save this review.");}}
async function saveSettings(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!settings)return;const f=new FormData(e.currentTarget);const payload={commissionBps:Number(f.get("commissionBps")),deliveryFeePaise:Math.round(Number(f.get("deliveryFeeRupees"))*100),freeDeliveryThresholdPaise:Math.round(Number(f.get("freeRupeeThreshold"))*100),minimumOrderPaise:Math.round(Number(f.get("minimumRupees"))*100),taxBps:Number(f.get("taxBps")),maintenanceMode:f.get("maintenanceMode")==="on"};const r=await fetch("/api/admin/settings",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)setSettingsError(d.error??"Settings could not be saved");else{setSettingsError("");setSettings(d.settings);setNotice("Platform settings saved. New checkouts will use these values.");}}
return <main className="wrap status" style={{textAlign:"left"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><div><div className="eyebrow">Operations</div><h1>Admin control center</h1></div><SignOutButton/></div>{loading&&!metrics&&<p role="status">Loading admin data…</p>}{error&&<p role="alert">{error} <button className="outline" onClick={()=>void load()}>Retry</button>{error.includes("access")&&<> · <a href="/login">Sign in with an admin account</a></>}</p>}{metricsError&&!error&&<p role="alert">Admin metrics: {metricsError}</p>}{productAccessError&&!error&&<p role="alert">Product publishing and moderation: {productAccessError}</p>}{settingsError&&!error&&<p role="alert">Platform settings: {settingsError}</p>}{notice&&<p role="status">{notice}</p>}{metrics&&<section className="benefit">{[["Orders",metrics.orders],["Customers",metrics.customers],["Sellers",metrics.sellers],["Approved products",metrics.products],["Captured revenue",inr(metrics.revenuePaise)],["Platform commission",inr(metrics.platformCommissionPaise)],["Refunds",inr(metrics.refundsPaise)],["Pending orders",metrics.pendingOrders]].map(([label,value])=><div key={String(label)}><b>{label}</b><p>{value}</p></div>)}</section>}
<section className="section"><h2>Sellers</h2><p>All seller accounts are shown here, including verified sellers and applications awaiting review. Identity proof is available only through short-lived private links and is deleted when a review decision is saved.</p><p>{sellers.filter(s=>s.status==="APPROVED").length} verified · {sellers.filter(s=>s.status==="PENDING").length} awaiting review · {sellers.filter(s=>s.status==="REJECTED").length} rejected · {sellers.filter(s=>s.status==="SUSPENDED").length} suspended</p>{sellerApplicationsError?<p role="alert">{sellerApplicationsError}</p>:sellerApplicationsLoaded&&sellers.length===0?<div className="empty">No seller accounts found.</div>:!sellerApplicationsLoaded?<p role="status">Loading sellers…</p>:sellers.map(s=><article className="product" key={s.id} style={{marginBottom:10}}><b>{s.storeName}</b> · <strong>{s.status==="APPROVED"?"Verified":s.status}</strong><p>{s.user.name} · {s.user.email}{s.user.phone?` · ${s.user.phone}`:""}</p><p>{s.description||"No farm description added yet."}</p><p>Store URL: <code>{s.slug}</code>{s.website&&<> · <a href={s.website} target="_blank" rel="noreferrer">Website</a></>}{s.locationName&&<> · {s.locationName}{s.locationState?`, ${s.locationState}`:""}</>}</p>{s.status==="APPROVED"&&s.verifiedAt&&<p>Verified {new Date(s.verifiedAt).toLocaleString("en-IN")}</p>}{s.status==="PENDING"&&<>{s.hasVerificationDocument?<p><a href={`/api/admin/vendors/${s.id}/verification-document`} target="_blank" rel="noreferrer">View private identity proof</a>{s.verificationSubmittedAt&&<> · Submitted {new Date(s.verificationSubmittedAt).toLocaleString("en-IN")}</>}</p>:<p role="status">Application received. The seller must upload verification proof from account settings before approval.</p>}<button className="outline" disabled={!s.hasVerificationDocument} onClick={()=>void moderate(`/api/admin/vendors/${s.id}`,"APPROVED")}>Approve</button> <button className="outline" onClick={()=>void moderate(`/api/admin/vendors/${s.id}`,"REJECTED")}>Reject</button></>}</article>)}</section>
<section className="section"><h2>Add a product</h2><p>Choose an approved seller. Published admin listings are available immediately and recorded in the audit log.</p><VendorProductForm admin approvedSellers={approvedSellers}/></section>
<section className="section"><h2>Product moderation</h2>{productAccessError?<p role="status">Product submissions could not be loaded. See the product access message above.</p>:products.length?products.map(p=><article className="product" key={p.id} style={{marginBottom:10}}>{p.imageUrl&&<Image src={p.imageUrl} alt={p.name} width={120} height={80} unoptimized style={{width:120,height:80,objectFit:"cover",borderRadius:8}}/>}<b>{p.name}</b><p>{p.seller.storeName} · {p.category.name}</p><button className="outline" onClick={()=>void moderate(`/api/admin/products/${p.id}`,"APPROVED")}>Approve</button> <button className="outline" onClick={()=>void moderate(`/api/admin/products/${p.id}`,"REJECTED")}>Reject</button></article>):<div className="empty">No products waiting for review.</div>}</section>
<AdminDeliveryQueue/><AdminFinanceQueue/><AdminCoupons/><AdminPrivacyQueue/>{settings&&<section className="section"><h2>Admin platform settings</h2><p>Changes apply to future checkouts; already-created orders keep their saved totals.</p><form onSubmit={saveSettings} style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:12,maxWidth:720}}><label>Default commission (basis points; 1000 = 10%)<input className="forminput" type="number" name="commissionBps" min="0" max="10000" step="1" defaultValue={settings.commissionBps}/></label><label>Delivery charge (₹)<input className="forminput" name="deliveryFeeRupees" type="number" min="0" step="0.01" defaultValue={settings.deliveryFeePaise/100}/></label><label>Free delivery threshold (₹)<input className="forminput" name="freeRupeeThreshold" type="number" min="0" step="0.01" defaultValue={settings.freeDeliveryThresholdPaise/100}/></label><label>Minimum order (₹)<input className="forminput" name="minimumRupees" type="number" min="0" step="0.01" defaultValue={settings.minimumOrderPaise/100}/></label><label>Tax rate (basis points)<input className="forminput" name="taxBps" type="number" min="0" max="10000" step="1" defaultValue={settings.taxBps}/></label><label><input type="checkbox" name="maintenanceMode" defaultChecked={settings.maintenanceMode}/> Maintenance mode</label><button className="primary">Save settings</button></form></section>}</main>}



