import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

const updateSchema = z.object({ commissionBps: z.number().int().min(0).max(10_000).optional(), deliveryFeePaise: z.number().int().min(0).max(10_000_000).optional(), freeDeliveryThresholdPaise: z.number().int().min(0).max(100_000_000).optional(), minimumOrderPaise: z.number().int().min(0).max(100_000_000).optional(), taxBps: z.number().int().min(0).max(10_000).optional(), maintenanceMode: z.boolean().optional() }).refine(value => Object.values(value).some(entry => entry !== undefined));
const keys = ["commissionBps", "deliveryFeePaise", "freeDeliveryThresholdPaise", "minimumOrderPaise", "taxBps", "maintenanceMode"] as const;
const defaults = { commissionBps: 1_000, deliveryFeePaise: 0, freeDeliveryThresholdPaise: 25_000, minimumOrderPaise: 0, taxBps: 0, maintenanceMode: false };
export async function GET() {
  try { await requireRole(["SUPER_ADMIN"]); } catch { return NextResponse.json({ error: "Super Admin access required" }, { status: 403 }); }
  const records = await db.platformConfig.findMany({ where: { key: { in: [...keys] } } });
  const settings = { ...defaults, ...Object.fromEntries(records.map(record => [record.key, record.value])) };
  return NextResponse.json({ settings });
}
export async function PATCH(request: Request) {
  let actor; try { actor = await requireRole(["SUPER_ADMIN"]); } catch { return NextResponse.json({ error: "Super Admin access required" }, { status: 403 }); }
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid setting values", details: parsed.error.flatten() }, { status: 400 });
  await db.$transaction(async tx => {
    for (const [key, value] of Object.entries(parsed.data)) {
      if (value === undefined) continue;
      const previous = await tx.platformConfig.findUnique({ where: { key } });
      await tx.platformConfig.upsert({ where: { key }, create: { key, value, updatedBy: actor.id }, update: { value, updatedBy: actor.id } });
      await tx.auditLog.create({ data: { actorId: actor.id, action: "PLATFORM_SETTING_UPDATED", entity: "PlatformConfig", entityId: key, metadata: { oldValue: previous?.value ?? null, newValue: value } } });
    }
  }, { isolationLevel: "Serializable" });
  const records = await db.platformConfig.findMany({ where: { key: { in: [...keys] } } });
  return NextResponse.json({ settings: { ...defaults, ...Object.fromEntries(records.map(record => [record.key, record.value])) } });
}
