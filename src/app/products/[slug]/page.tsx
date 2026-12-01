import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { inr } from "@/lib/money";
import { AddToCart } from "@/components/add-to-cart";
export default async function ProductDetail({ params }: { params: Promise<{slug:string}> }) {
 const {slug}=await params; let product;
 try { product=await db.product.findFirst({where:{slug,status:"APPROVED",seller:{status:"APPROVED"}},include:{seller:true,category:true}}); } catch { notFound(); }
 if(!product) notFound();
 return <main className="wrap status" style={{textAlign:"left"}}><Link href="/products">← All products</Link><div style={{display:"grid",gridTemplateColumns:"minmax(240px,1fr) 1fr",gap:40,marginTop:30}}><div className="productimg" style={{height:350}}>{product.imageUrl?<Image src={product.imageUrl} alt={product.name} width={700} height={500} unoptimized style={{width:"100%",height:"100%",objectFit:"cover"}}/>:"Farm fresh"}</div><div><div className="eyebrow">{product.category.name}</div><h1 style={{fontSize:36}}>{product.name}</h1><p>{product.description}</p><p><b>{inr(product.pricePaise)}</b> / {product.unit}</p><p>Sold by <b>{product.seller.storeName}</b></p><p>{product.stock} {product.unit} available</p><AddToCart productId={product.id}/></div></div></main>;
}
