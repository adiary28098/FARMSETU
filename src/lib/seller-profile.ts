import { z } from "zod";

export const sellerWebsiteSchema = z.string().trim().max(2048).url().refine(value => {
  const protocol = new URL(value).protocol;
  return protocol === "https:" || protocol === "http:";
}, "Website must use an http or https address.");

export function createSellerSlug(storeName: string, userId: string): string {
  const base = storeName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
    .replace(/-$/g, "");
  const suffix = userId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(-8);
  return `${base || "farm"}-${suffix || "seller"}`;
}
