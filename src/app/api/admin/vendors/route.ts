import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
export async function GET(){try{await requireRole(["ADMIN","SUPER_ADMIN","SELLER_VERIFICATION"]);}catch{return NextResponse.json({error:"Seller verification access required"},{status:403});}const sellers=await db.seller.findMany({where:{status:"PENDING"},select:{id:true,storeName:true,slug:true,description:true,createdAt:true,user:{select:{name:true,email:true,phone:true}}},orderBy:{createdAt:"asc"},take:100});return NextResponse.json({sellers});}
