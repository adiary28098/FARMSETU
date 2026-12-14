import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", database: "connected" }, { headers });
  } catch (error) {
    console.error("Database health check failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ status: "degraded", database: "unavailable" }, { status: 503, headers });
  }
}
