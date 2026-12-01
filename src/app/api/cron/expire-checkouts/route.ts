import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { expireCheckoutReservations } from "@/lib/reservations";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return NextResponse.json({ error: "Reservation expiry requires a CRON_SECRET of at least 32 characters" }, { status: 503 });
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const expectedBytes = Buffer.from(secret);
  const suppliedBytes = Buffer.from(supplied);
  if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await expireCheckoutReservations();
    return NextResponse.json({ ok: true, ...result });
  } catch {
    return NextResponse.json({ error: "Reservation expiry failed" }, { status: 503 });
  }
}
