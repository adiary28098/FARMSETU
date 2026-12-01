import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
export async function GET(){try{await requireRole(["FINANCE_ADMIN","SUPER_ADMIN"]);}catch{return NextResponse.json({error:"Finance admin access required"},{status:403});}const refunds=await db.refund.findMany({where:{status:{in:["PENDING","SUBMITTED","FAILED"]}},include:{order:{select:{number:true}},payment:{select:{providerPaymentId:true}}},orderBy:{createdAt:"asc"},take:100});return NextResponse.json({refunds});}
