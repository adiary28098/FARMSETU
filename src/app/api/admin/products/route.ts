import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  detectProductImageFormat,
  PRODUCT_IMAGE_BUCKET,
  PRODUCT_IMAGE_MAX_BYTES,
} from "@/lib/product-images";

export const runtime = "nodejs";

const createProduct = z.object({
  sellerId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(140),
  categoryId: z.string().min(1),
  description: z.string().trim().min(10).max(3000),
  unit: z.string().trim().min(1).max(30),
  pricePaise: z.number().int().positive().max(100_000_000),
  stock: z.number().int().min(0).max(100_000),
  imageUrl: z.preprocess(
    value => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().url().max(2048).refine(value => ["http:", "https:"].includes(new URL(value).protocol)).optional(),
  ),
});

export async function GET() {
  try {
    await requireRole(["ADMIN", "SUPER_ADMIN", "PRODUCT_MODERATOR"]);
  } catch {
    return NextResponse.json({ error: "Product moderation access required" }, { status: 403 });
  }
  const [products, sellers] = await Promise.all([
    db.product.findMany({
      where: { status: "PENDING" },
      include: { seller: { select: { storeName: true } }, category: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
      take: 100,
    }),
    db.seller.findMany({
      where: { status: "APPROVED" },
      select: { id: true, storeName: true },
      orderBy: { storeName: "asc" },
      take: 200,
    }),
  ]);
  return NextResponse.json({ products, sellers });
}

export async function POST(request: Request) {
  let actor;
  try {
    actor = await requireRole(["ADMIN", "SUPER_ADMIN", "PRODUCT_MODERATOR"]);
  } catch {
    return NextResponse.json({ error: "Administrator product access required" }, { status: 403 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > PRODUCT_IMAGE_MAX_BYTES + 16 * 1024) {
    return NextResponse.json({ error: "Product image form must be 4 MB or smaller." }, { status: 413 });
  }

  let fields: Record<string, unknown>;
  let image: File | null = null;
  if (request.headers.get("content-type")?.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: "Invalid product form data." }, { status: 400 });
    }
    const imageEntry = form.get("image");
    if (imageEntry instanceof File && imageEntry.size > 0) image = imageEntry;
    fields = {
      sellerId: form.get("sellerId"),
      name: form.get("name"),
      slug: form.get("slug"),
      categoryId: form.get("categoryId"),
      description: form.get("description"),
      unit: form.get("unit"),
      pricePaise: Number(form.get("pricePaise")),
      stock: Number(form.get("stock")),
      imageUrl: String(form.get("imageUrl") ?? "").trim() || undefined,
    };
  } else {
    fields = await request.json().catch(() => null) ?? {};
  }

  if (image && fields.imageUrl) {
    return NextResponse.json({ error: "Choose an uploaded image or an image URL, not both." }, { status: 400 });
  }
  const parsed = createProduct.safeParse(fields);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid product details.", details: parsed.error.flatten() }, { status: 400 });
  }
  if (!image && !parsed.data.imageUrl) {
    return NextResponse.json({ error: "Add a product photo by uploading an image or providing an image URL." }, { status: 400 });
  }

  const [category, seller] = await Promise.all([
    db.category.findUnique({ where: { id: parsed.data.categoryId } }),
    db.seller.findUnique({ where: { id: parsed.data.sellerId }, select: { id: true, status: true } }),
  ]);
  if (!category?.active) return NextResponse.json({ error: "Active category not found." }, { status: 400 });
  if (!seller || seller.status !== "APPROVED") {
    return NextResponse.json({ error: "Choose an approved seller for this product." }, { status: 400 });
  }

  let storage: ReturnType<typeof createClient> | null = null;
  let uploadedPath: string | null = null;
  let imageUrl = parsed.data.imageUrl;
  if (image) {
    if (image.size > PRODUCT_IMAGE_MAX_BYTES) {
      return NextResponse.json({ error: "Product images must be 4 MB or smaller." }, { status: 413 });
    }
    const bytes = new Uint8Array(await image.arrayBuffer());
    const format = detectProductImageFormat(bytes, image.type);
    if (!format) return NextResponse.json({ error: "Upload a valid JPEG, PNG, or WebP image." }, { status: 415 });

    const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseSecret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !supabaseSecret) {
      return NextResponse.json({ error: "Product image storage is not configured. See the staging storage setup instructions." }, { status: 503 });
    }
    storage = createClient(supabaseUrl, supabaseSecret, { auth: { autoRefreshToken: false, persistSession: false } });
    uploadedPath = `${seller.id}/${randomUUID()}.${format.extension}`;
    const { error: uploadError } = await storage.storage.from(PRODUCT_IMAGE_BUCKET).upload(uploadedPath, bytes, {
      contentType: format.contentType,
      cacheControl: "31536000",
      upsert: false,
    });
    if (uploadError) {
      console.error("Admin product image upload failed", { name: uploadError.name, statusCode: uploadError.statusCode });
      return NextResponse.json({ error: "Image storage is unavailable. Confirm the staging product-image bucket is set up." }, { status: 503 });
    }
    imageUrl = storage.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(uploadedPath).data.publicUrl;
  }

  try {
    const product = await db.$transaction(async tx => {
      const created = await tx.product.create({
        data: {
          ...parsed.data,
          imageUrl,
          sellerId: seller.id,
          status: "APPROVED",
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "ADMIN_PRODUCT_CREATED",
          entity: "Product",
          entityId: created.id,
          metadata: { sellerId: seller.id },
        },
      });
      return created;
    });
    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    if (storage && uploadedPath) {
      const { error: cleanupError } = await storage.storage.from(PRODUCT_IMAGE_BUCKET).remove([uploadedPath]);
      if (cleanupError) {
        console.error("Could not remove orphaned admin product image", { name: cleanupError.name, statusCode: cleanupError.statusCode });
      }
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Could not create product; check that its slug is unique." }, { status: 409 });
    }
    throw error;
  }
}
