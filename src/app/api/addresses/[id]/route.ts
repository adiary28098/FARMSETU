import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
export async function DELETE(_request: Request, { params }: { params: Promise<{id:string}> }) {
  let user; try { user = await requireRole(["CUSTOMER"]); } catch { return NextResponse.json({ error: "Customer authentication required" }, { status: 403 }); }
  const { id } = await params;
  const result = await db.address.deleteMany({ where: { id, userId: user.id } });
  return result.count ? new Response(null, { status: 204 }) : NextResponse.json({ error: "Address not found" }, { status: 404 });
}
