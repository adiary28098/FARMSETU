import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "KhetBazaar | Khet Se Bazaar Tak", description: "Shop fresh produce and dairy directly from local Indian farms." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
