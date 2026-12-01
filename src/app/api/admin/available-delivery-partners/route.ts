import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
export async function GET(){try{await requireRole(["ADMIN","SUPER_ADMIN","OPERATIONS_ADMIN"]);}catch{return NextResponse.json({error:"Operations admin access required"},{status:403});}const partners=await db.deliveryPartner.findMany({where:{status:"APPROVED",available:true},select:{id:true,vehicleType:true,user:{select:{name:true,phone:true}}},take:100});return NextResponse.json({partners});}
