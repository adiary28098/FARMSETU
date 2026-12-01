import Link from "next/link";
import { VendorProductForm } from "@/components/vendor-product-form";
export default function NewProduct(){return <main className="wrap status" style={{textAlign:"left"}}><Link href="/vendor">← Vendor dashboard</Link><h1>List a product</h1><p>New listings are reviewed before they appear to customers.</p><VendorProductForm/></main>}
