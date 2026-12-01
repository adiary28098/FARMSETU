import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
export async function GET(){try{await requireRole(["ADMIN","SUPER_ADMIN","OPERATIONS_ADMIN"]);}catch{return NextResponse.json({error:"Operations admin access required"},{status:403});}const deliveries=await db.delivery.findMany({where:{status:{in:["UNASSIGNED","FAILED"]}},include:{vendorOrder:{select:{seller:{select:{storeName:true}}}},order:{select:{number:true,addressSnapshot:true}}},orderBy:{createdAt:"asc"},take:100});return NextResponse.json({deliveries});}
