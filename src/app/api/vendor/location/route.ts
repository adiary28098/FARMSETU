import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

const locationSchema = z.object({
  locationName: z.string().trim().max(120).transform(value => value || null),
  locationState: z.string().trim().max(80).transform(value => value || null),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  clearCoordinates: z.boolean().default(false),
}).refine(value => (value.latitude === undefined) === (value.longitude === undefined), {
  message: "Both coordinates are required.",
}).refine(value => !value.clearCoordinates || value.latitude === undefined, {
  message: "Choose a new location or clear the current one, not both.",
});

export async function PATCH(request: Request) {
  let user;
  try { user = await requireRole(["VENDOR"]); }
  catch (error) {
    if (!(error instanceof Error) || error.message !== "FORBIDDEN") throw error;
    return NextResponse.json({ error: "Seller sign-in required." }, { status: 403 });
  }

  const parsed = locationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid farm location.", details: parsed.error.flatten() }, { status: 400 });
  const seller = await db.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!seller) return NextResponse.json({ error: "Seller application not found." }, { status: 404 });

  const location = await db.seller.update({
    where: { id: seller.id },
    data: {
      locationName: parsed.data.locationName,
      locationState: parsed.data.locationState,
      ...(parsed.data.clearCoordinates
        ? { locationLat: null, locationLng: null }
        : parsed.data.latitude !== undefined && parsed.data.longitude !== undefined
          ? {
              locationLat: Math.round(parsed.data.latitude * 1000) / 1000,
              locationLng: Math.round(parsed.data.longitude * 1000) / 1000,
            }
          : {}),
    },
    select: { locationName: true, locationState: true, locationLat: true, locationLng: true },
  });
  return NextResponse.json({ location: { locationName: location.locationName, locationState: location.locationState, hasCoordinates: location.locationLat !== null && location.locationLng !== null } });
}
