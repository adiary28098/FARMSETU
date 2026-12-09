import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";

const requestSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radiusKm: z.number().int().min(1).max(250).default(50),
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
});

type NearbyProduct = {
  id: string;
  name: string;
  slug: string;
  unit: string;
  pricePaise: number;
  stock: number;
  imageUrl: string | null;
  sellerName: string;
  sellerSlug: string;
  locationName: string | null;
  locationState: string | null;
  distanceKm: number;
};

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Share a valid location to find nearby products." }, { status: 400 });
  const { latitude, longitude, radiusKm, q, category } = parsed.data;
  const latitudeDelta = radiusKm / 110.574;
  const longitudeDelta = Math.min(180, radiusKm / (111.32 * Math.max(0.01, Math.cos(latitude * Math.PI / 180))));
  const lowerLongitude = longitude - longitudeDelta;
  const upperLongitude = longitude + longitudeDelta;
  const longitudeCondition = lowerLongitude < -180
    ? Prisma.sql`(s."locationLng" >= ${lowerLongitude + 360} OR s."locationLng" <= ${upperLongitude})`
    : upperLongitude > 180
      ? Prisma.sql`(s."locationLng" >= ${lowerLongitude} OR s."locationLng" <= ${upperLongitude - 360})`
      : Prisma.sql`s."locationLng" BETWEEN ${lowerLongitude} AND ${upperLongitude}`;

  const conditions = [
    Prisma.sql`p."status" = 'APPROVED'::"ProductStatus"`,
    Prisma.sql`p."stock" > 0`,
    Prisma.sql`s."status" = 'APPROVED'::"SellerStatus"`,
    Prisma.sql`s."locationLat" BETWEEN ${Math.max(-90, latitude - latitudeDelta)} AND ${Math.min(90, latitude + latitudeDelta)}`,
    longitudeCondition,
  ];
  if (q) conditions.push(Prisma.sql`p."name" ILIKE ${`%${q.replace(/[%_]/g, "\\$&")}%`}`);
  if (category) conditions.push(Prisma.sql`(c."slug" = ${category.trim().toLowerCase()} OR c."name" ILIKE ${category})`);

  const distanceExpression = Prisma.sql`6371.0088 * 2 * ASIN(SQRT(LEAST(1.0,
    POWER(SIN(RADIANS(s."locationLat" - ${latitude}) / 2), 2) +
    COS(RADIANS(${latitude})) * COS(RADIANS(s."locationLat")) *
    POWER(SIN(RADIANS(s."locationLng" - ${longitude}) / 2), 2)
  )))`;
  const products = await db.$queryRaw<NearbyProduct[]>(Prisma.sql`
    SELECT p."id", p."name", p."slug", p."unit", p."pricePaise", p."stock", p."imageUrl",
      s."storeName" AS "sellerName", s."slug" AS "sellerSlug",
      s."locationName", s."locationState", ${distanceExpression} AS "distanceKm"
    FROM "Product" p
    JOIN "Seller" s ON s."id" = p."sellerId"
    JOIN "Category" c ON c."id" = p."categoryId"
    WHERE ${Prisma.join(conditions, " AND ")}
    AND c."active" = true
    AND ${distanceExpression} <= ${radiusKm}
    ORDER BY "distanceKm" ASC, p."createdAt" DESC
    LIMIT 60
  `);
  return NextResponse.json({ products });
}
