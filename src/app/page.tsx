import Image from "next/image";
import Link from "next/link";
import { Apple, ArrowRight, BadgeCheck, Carrot, Leaf, MapPin, Milk, PackageCheck, ShieldCheck, Sprout, Wheat } from "lucide-react";
import { db } from "@/lib/db";
import { inr } from "@/lib/money";
import type { Prisma } from "@prisma/client";

const categories = [
  { name: "Vegetables", slug: "vegetables", description: "Everyday greens and seasonal picks", icon: Carrot },
  { name: "Fruits", slug: "fruits", description: "Fresh, naturally sweet harvests", icon: Apple },
  { name: "Dairy", slug: "dairy", description: "Locally made and farm fresh", icon: Milk },
  { name: "Grains & Rice", slug: "grains-rice", description: "Staples with a traceable source", icon: Wheat },
  { name: "Pulses", slug: "pulses", description: "Wholesome pantry essentials", icon: Sprout },
  { name: "Farm Boxes", slug: "farm-boxes", description: "Useful goods for growing well", icon: PackageCheck },
];

export const dynamic = "force-dynamic";

export default async function Home() {
  let products: Prisma.ProductGetPayload<{ include: { seller: true } }>[] = [];
  let catalogError = false;
  try {
    products = await db.product.findMany({
      where: { status: "APPROVED", stock: { gt: 0 }, seller: { status: "APPROVED" } },
      include: { seller: true },
      orderBy: { createdAt: "desc" },
      take: 4,
    });
  } catch (error) {
    console.error("Could not load featured marketplace products", error);
    catalogError = true;
  }

  return <main className="home-page">
    <section className="home-hero">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <div className="hero-kicker"><span className="eyebrow-dot" /> Khet Se Bazaar Tak</div>
          <h1>Fresh from the farm.<br /><span>Fair for everyone.</span></h1>
          <p>Shop thoughtfully sourced produce and everyday essentials, directly from the people who grow them.</p>
          <div className="hero-actions">
            <Link className="button button-primary" href="/products">Explore the marketplace <ArrowRight size={17} aria-hidden="true" /></Link>
            <Link className="button button-secondary" href="/sell">Sell on KhetBazaar</Link>
          </div>
          <div className="hero-assurance">
            <span><ShieldCheck size={17} aria-hidden="true" /> Reviewed local sellers</span>
            <span><MapPin size={17} aria-hidden="true" /> Clear product origins</span>
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-art-frame">
            <Image src="/khetbazaar-farm.svg" alt="Illustration of a farm and fresh harvest" width={640} height={420} priority />
          </div>
          <div className="hero-floating-card">
            <span className="floating-icon"><BadgeCheck size={21} aria-hidden="true" /></span>
            <span><strong>Grown with care</strong><small>From verified local sellers</small></span>
          </div>
          <div className="hero-caption"><Leaf size={15} aria-hidden="true" /> A better connection to your food</div>
        </div>
      </div>
    </section>

    <div className="trust-strip">
      <div className="wrap trust-strip-inner">
        <span><BadgeCheck size={18} aria-hidden="true" /> Sellers reviewed before listing</span>
        <span><MapPin size={18} aria-hidden="true" /> Know where your food comes from</span>
        <span><ShieldCheck size={18} aria-hidden="true" /> Secure checkout and support</span>
      </div>
    </div>

    <section className="wrap home-section" aria-labelledby="categories-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Browse the marketplace</p>
          <h2 id="categories-heading">Shop by category</h2>
          <p className="section-description">Good things from nearby farms, selected for your everyday table.</p>
        </div>
        <Link className="text-link" href="/products">View all products <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      <div className="category-grid">
        {categories.map(({ name, slug, description, icon: Icon }, index) => <Link className="category-card" key={name} href={`/products?category=${encodeURIComponent(slug)}`}>
          <span className="category-card-top"><span className="category-icon"><Icon size={23} strokeWidth={1.8} aria-hidden="true" /></span><span className="category-number">{String(index + 1).padStart(2, "0")}</span></span>
          <strong>{name}</strong>
          <small>{description}</small>
          <span className="category-card-link">Explore <ArrowRight size={15} aria-hidden="true" /></span>
        </Link>)}
      </div>
    </section>

    <section className="featured-section" aria-labelledby="featured-heading">
      <div className="wrap home-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">From our sellers</p>
            <h2 id="featured-heading">Fresh picks</h2>
            <p className="section-description">A thoughtful selection from approved KhetBazaar sellers.</p>
          </div>
          <Link className="text-link" href="/products">Browse marketplace <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        <div className="products">
          {products.length ? products.map(product => <Link className="product" href={`/products/${product.slug}`} key={product.id}>
            <div className="productimg">{product.imageUrl
              ? <Image src={product.imageUrl} alt={product.name} width={300} height={180} unoptimized />
              : <Image src="/fresh-harvest.svg" alt="Fresh farm produce" width={300} height={180} />}</div>
            <div className="product-card-content">
              <h3>{product.name}</h3>
              <small>{product.seller.storeName} · {product.unit}</small>
              <div className="productfoot"><b>{inr(product.pricePaise)}</b><span>View item <ArrowRight size={14} aria-hidden="true" /></span></div>
            </div>
          </Link>) : catalogError ? <div className="empty featured-empty" role="alert">
            <span className="empty-icon"><Sprout size={24} aria-hidden="true" /></span>
            <div><strong>Marketplace products are temporarily unavailable.</strong><p>Please try again later.</p></div>
          </div> : <div className="empty featured-empty">
            <span className="empty-icon"><Sprout size={24} aria-hidden="true" /></span>
            <div><strong>The marketplace is ready to grow.</strong><p>Products from verified sellers will appear here as the catalog is set up.</p></div>
            <Link className="text-link" href="/sell">Become a seller <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>}
        </div>
      </div>
    </section>

    <section className="wrap home-section">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Why KhetBazaar</p>
          <h2>A marketplace built on trust</h2>
        </div>
      </div>
      <div className="benefit-grid">
        <article className="benefit-card"><span className="benefit-icon"><Leaf size={21} aria-hidden="true" /></span><h3>Closer to the source</h3><p>Discover farmers, dairy producers, and local businesses behind your everyday essentials.</p></article>
        <article className="benefit-card"><span className="benefit-icon"><BadgeCheck size={21} aria-hidden="true" /></span><h3>Reviewed sellers</h3><p>Seller identities are checked before their products can be listed for customers.</p></article>
        <article className="benefit-card"><span className="benefit-icon"><ShieldCheck size={21} aria-hidden="true" /></span><h3>Clear and considered</h3><p>See product details, seller information, and pricing before you decide.</p></article>
      </div>
    </section>

    <section className="wrap seller-callout">
      <div className="seller-callout-copy">
        <p className="eyebrow">For farmers and producers</p>
        <h2>Your harvest deserves a wider market.</h2>
        <p>Create a seller account, build your profile when you are ready, and connect with customers looking for fresh local products.</p>
        <Link className="button button-light" href="/signup?type=VENDOR">Start selling <ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
      <div className="seller-callout-art" aria-hidden="true"><Wheat size={100} strokeWidth={1.1} /></div>
    </section>
  </main>;
}
