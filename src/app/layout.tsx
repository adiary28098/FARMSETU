import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "FARMSETU | From Farm to Family", description: "Shop fresh produce and dairy from local Indian farms." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
