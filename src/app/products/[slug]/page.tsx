import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/add-to-cart";
import { ContactSeller } from "@/components/contact-seller";
import { ProductReviewForm } from "@/components/product-review-form";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { inr } from "@/lib/money";

export default async function ProductDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await db.product.findFirst({
    where: { slug, status: "APPROVED", seller: { status: "APPROVED" } },
    include: { seller: true, category: true },
  });
  if (!product) notFound();

  const [rating, reviews, user] = await Promise.all([
    db.productReview.aggregate({ where: { productId: product.id }, _avg: { rating: true }, _count: { _all: true } }),
    db.productReview.findMany({
      where: { productId: product.id },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    currentUser(),
  ]);

  return <main className="wrap status" style={{ textAlign: "left" }}>
    <Link href="/products">← All products</Link>
    <div style={{ display: "grid", gridTemplateColumns: "minmax(240px,1fr) 1fr", gap: 40, marginTop: 30 }}>
      <div className="productimg" style={{ height: 350 }}>
        {product.imageUrl
          ? <Image src={product.imageUrl} alt={product.name} width={700} height={500} unoptimized style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <Image src="/fresh-harvest.svg" alt="Illustration of fresh farm produce" width={700} height={420} style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
      </div>
      <div>
        <div className="eyebrow">{product.category.name}</div>
        <h1 style={{ fontSize: 36 }}>{product.name}</h1>
        <p>{product.description}</p>
        <p><b>{inr(product.pricePaise)}</b> / {product.unit}</p>
        <p>Sold by <b>{product.seller.storeName}</b></p>
        {product.seller.website && <p><a href={product.seller.website} target="_blank" rel="noreferrer">Visit seller website ↗</a></p>}
        <p>{product.stock} {product.unit} available</p>
        {product.seller.locationName && <p>Farm location: {product.seller.locationName}{product.seller.locationState ? `, ${product.seller.locationState}` : ""}</p>}
        <p aria-label="Average customer rating">
          {rating._count._all ? `${(rating._avg.rating ?? 0).toFixed(1)} / 5 · ${rating._count._all} verified review${rating._count._all === 1 ? "" : "s"}` : "No customer reviews yet"}
        </p>
        <AddToCart productId={product.id} />
      </div>
    </div>
    <ContactSeller productId={product.id} signedIn={Boolean(user?.active)} />
    <section className="section">
      <h2>Verified customer reviews</h2>
      {reviews.length ? reviews.map(review => <article className="product" key={review.id} style={{ marginBottom: 10 }}>
        <b>{review.rating} / 5 · {review.user.name}</b>
        <p>{review.body}</p>
        <small>{new Date(review.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}</small>
      </article>) : <div className="empty">No reviews yet. Verified buyers can share feedback after delivery.</div>}
    </section>
    <ProductReviewForm productId={product.id} />
  </main>;
}
