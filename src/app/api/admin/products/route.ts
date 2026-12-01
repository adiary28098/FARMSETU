import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
export async function GET(){try{await requireRole(["ADMIN","SUPER_ADMIN","PRODUCT_MODERATOR"]);}catch{return NextResponse.json({error:"Product moderation access required"},{status:403});}const products=await db.product.findMany({where:{status:"PENDING"},include:{seller:{select:{storeName:true}},category:{select:{name:true}}},orderBy:{createdAt:"asc"},take:100});return NextResponse.json({products});}
