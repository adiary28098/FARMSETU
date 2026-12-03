import type { Metadata } from "next";
import "./globals.css";
import { SiteFooter, SiteHeader } from "@/components/site-shell";
import { currentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "KhetBazaar | Khet Se Bazaar Tak", description: "Shop fresh produce and dairy directly from local Indian farms." };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await currentUser();
  return <html lang="en"><body><SiteHeader userName={user?.name} />{children}<SiteFooter /></body></html>;
}
