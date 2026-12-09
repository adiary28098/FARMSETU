import Link from "next/link";
import { ArrowRight, ArrowUpRight, Leaf, Search, ShoppingBasket, UserRound } from "lucide-react";
import { SignOutButton } from "@/components/sign-out-button";

const categories = [
  { name: "Vegetables", slug: "vegetables" },
  { name: "Fruits", slug: "fruits" },
  { name: "Dairy", slug: "dairy" },
  { name: "Grains & Rice", slug: "grains-rice" },
  { name: "Pulses", slug: "pulses" },
  { name: "Farm Boxes", slug: "farm-boxes" },
];

export function SiteHeader({ userName }: { userName?: string }) {
  return <>
    <div className="utility-bar">
      <div className="wrap utility-bar-inner">
        <span><span className="utility-dot" /> Fresh from local farms, fairly priced</span>
        <Link href="/sell">Grow with KhetBazaar <ArrowUpRight size={14} aria-hidden="true" /></Link>
      </div>
    </div>
    <header className="site-header">
      <div className="wrap header-main">
        <Link className="brand-lockup" href="/" aria-label="KhetBazaar home">
          <span className="brand-mark"><Leaf size={21} strokeWidth={2.2} aria-hidden="true" /></span>
          <span className="brand-copy"><strong>KhetBazaar</strong><small>Khet Se Bazaar Tak</small></span>
        </Link>
        <form action="/products" className="site-search" role="search">
          <Search size={18} aria-hidden="true" />
          <input name="q" aria-label="Search products" placeholder="Search fresh produce, dairy and more" />
          <button type="submit">Search</button>
        </form>
        <div className="header-actions">
          <Link className="header-action cart-action" href="/cart">
            <ShoppingBasket size={19} aria-hidden="true" /><span>Cart</span>
          </Link>
          {userName
            ? <div className="account-actions">
                <Link className="header-action" href="/account"><UserRound size={18} aria-hidden="true" /><span>My account</span></Link>
                <SignOutButton />
              </div>
            : <div className="auth-actions">
                <Link className="sign-in-link" href="/login">Sign in</Link>
                <Link className="button button-primary header-create" href="/signup">Create account <ArrowRight size={16} aria-hidden="true" /></Link>
              </div>}
        </div>
      </div>
      <nav className="categorybar" aria-label="Shop categories">
        <div className="wrap categoryrow">
          <Link className="category-all" href="/products">Shop all</Link>
          {categories.map(category => <Link key={category.slug} href={`/products?category=${encodeURIComponent(category.slug)}`}>{category.name}</Link>)}
          <Link className="farmer-link" href="/signup?type=VENDOR">For farmers <ArrowRight size={15} aria-hidden="true" /></Link>
        </div>
      </nav>
    </header>
  </>;
}

export function SiteFooter() {
  return <footer className="site-footer">
    <div className="wrap footer-main">
      <div className="footer-brand">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark"><Leaf size={20} aria-hidden="true" /></span>
          <span className="brand-copy"><strong>KhetBazaar</strong><small>Khet Se Bazaar Tak</small></span>
        </Link>
        <p>Good food, fair trade, and a closer connection between the people who grow and the people who eat.</p>
      </div>
      <div className="footer-column">
        <h2>Marketplace</h2>
        <Link href="/products">Browse products</Link>
        <Link href="/sell">Become a seller</Link>
        <Link href="/delivery/apply">Become a delivery partner</Link>
      </div>
      <div className="footer-column">
        <h2>About KhetBazaar</h2>
        <Link href="/about">Our story</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms of service</Link>
      </div>
      <div className="footer-note">
        <span className="footer-note-mark"><Leaf size={18} aria-hidden="true" /></span>
        <p>Supporting local farms and the communities around them.</p>
      </div>
    </div>
    <div className="footer-bottom">
      <div className="wrap footer-bottom-inner">
        <span>© {new Date().getFullYear()} KhetBazaar</span>
        <span>From farm to family, with care.</span>
      </div>
    </div>
  </footer>;
}
