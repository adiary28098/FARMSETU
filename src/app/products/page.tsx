import Link from "next/link";
import Image from "next/image";
import { db } from "@/lib/db";
import { inr } from "@/lib/money";
import { NearbyProducts } from "@/components/nearby-products";
import type { Prisma } from "@prisma/client";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string }> }) {
  const { q, category } = await searchParams;
  let products: Prisma.ProductGetPayload<{ include: { seller: true } }>[] = [];
  let categories: { name: string; slug: string }[] = [];
  let catalogError = false;
  try {
    [products, categories] = await Promise.all([
      db.product.findMany({ where: { status: "APPROVED", stock: { gt: 0 }, seller: { status: "APPROVED" }, ...(q ? { name: { contains: q, mode: "insensitive" } as const } : {}), ...(category ? { category: { OR: [{ slug: category.trim().toLowerCase() }, { name: { equals: category, mode: "insensitive" } }] } } : {}) }, include: { seller: true }, orderBy: { name: "asc" }, take: 60 }),
      db.category.findMany({ where: { active: true }, select: { name: true, slug: true }, orderBy: { name: "asc" } })
    ]);
  } catch (error) {
    console.error("Could not load marketplace catalog", error);
    catalogError = true;
  }
  return <main className="wrap status" style={{textAlign:"left"}}><Link href="/">← KhetBazaar</Link><div className="sectionhead" style={{marginTop:28}}><div><div className="eyebrow">Marketplace</div><h1 style={{fontSize:34,margin:"8px 0"}}>Fresh from local sellers</h1><p>Search the catalog and explore available products.</p></div></div><form action="/products" className="search" style={{maxWidth:620,margin:"22px 0"}}><input name="q" defaultValue={q} placeholder="Search products" aria-label="Search products"/><button>Search</button></form><div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:24}}><Link className="outline" href="/products">All products</Link>{categories.map(c=><Link className="outline" key={c.slug} href={`/products?category=${encodeURIComponent(c.slug)}`}>{c.name}</Link>)}</div><NearbyProducts query={{ q, category }}/><section className="section"><h2>All available products</h2>{catalogError && <p role="alert">The marketplace catalog is temporarily unavailable. Please try again later.</p>}{products.length ? <div className="products">{products.map(p=><Link className="product" key={p.id} href={`/products/${p.slug}`}><div className="productimg">{p.imageUrl ? <Image src={p.imageUrl} alt={p.name} width={300} height={150} unoptimized style={{width:"100%",height:"100%",objectFit:"cover"}}/> : <Image src="/fresh-harvest.svg" alt="Illustration of fresh farm produce" width={300} height={150} style={{width:"100%",height:"100%",objectFit:"cover"}}/>}</div><h3>{p.name}</h3><small>{p.seller.storeName} · {p.unit}</small><div className="productfoot"><b>{inr(p.pricePaise)}</b><span className="outline">Details →</span></div></Link>)}</div> : !catalogError && <div className="empty">{q || category ? "No available products match your search." : "The catalog is ready for verified sellers. Products appear here after they are added and approved."}</div>}</section></main>;
}
