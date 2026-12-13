import { PrismaClient, type Role } from "@prisma/client";
import { z } from "zod";
import { setLocalDemoPassword } from "../src/lib/local-demo-auth";

const prisma = new PrismaClient();
const roleSchema = z.enum(["ADMIN", "CUSTOMER", "VENDOR", "DELIVERY_PARTNER", "STAFF"]);
const accountsSchema = z.array(z.object({ email: z.string().email(), name: z.string().min(2), role: roleSchema, password: z.string().min(12) })).length(5);
const categories = [
  ["Vegetables", "vegetables"], ["Fruits", "fruits"], ["Dairy", "dairy"], ["Grains & Rice", "grains-rice"],
  ["Pulses", "pulses"], ["Spices", "spices"], ["Honey & Eggs", "honey-eggs"], ["Farm Boxes", "farm-boxes"],
] as const;

async function main() {
  if (process.env.NODE_ENV === "production" || process.env.DEMO_MODE !== "local") {
    throw new Error("Demo seeding is allowed only when DEMO_MODE=local and NODE_ENV is not production.");
  }
  process.env.LOCAL_DEMO_SEED = "1";
  let raw: unknown;
  try { raw = JSON.parse(process.env.DEMO_USERS_JSON ?? ""); } catch { throw new Error("DEMO_USERS_JSON must contain five local demo accounts."); }
  const parsed = accountsSchema.safeParse(raw);
  if (!parsed.success) throw new Error("DEMO_USERS_JSON must contain five accounts with email, name, one of ADMIN/CUSTOMER/VENDOR/DELIVERY_PARTNER/STAFF, and a 12+ character password.");
  const roles = new Set(parsed.data.map(account => account.role));
  if (roles.size !== 5) throw new Error("Configure one unique demo account for each role.");

  for (const [name, slug] of categories) await prisma.category.upsert({ where: { slug }, create: { name, slug }, update: { name, active: true } });
  const createdUsers = new Map<string, string>();
  for (const account of parsed.data) {
    const primaryRole: Role = account.role;
    const phone = account.role === "ADMIN" || account.role === "STAFF" ? null : account.role === "CUSTOMER" ? "+919876543201" : account.role === "VENDOR" ? "+919876543202" : "+919876543203";
    const user = await prisma.user.upsert({
      where: { email: account.email.toLowerCase() },
      create: { email: account.email.toLowerCase(), name: account.name, role: primaryRole, phone },
      update: { name: account.name, role: primaryRole, active: true, authId: null, phone },
    });
    createdUsers.set(account.role, user.id);
    if (account.role !== "CUSTOMER" && account.role !== "STAFF") {
      await prisma.userRoleGrant.upsert({ where: { userId_role: { userId: user.id, role: "CUSTOMER" } }, create: { userId: user.id, role: "CUSTOMER" }, update: {} });
    }
    if (account.role === "STAFF") {
      await prisma.userRoleGrant.upsert({ where: { userId_role: { userId: user.id, role: "FINANCE_ADMIN" } }, create: { userId: user.id, role: "FINANCE_ADMIN" }, update: {} });
    }
    setLocalDemoPassword(user.id, user.email, account.password);
  }

  const vendorId = createdUsers.get("VENDOR");
  const customerId = createdUsers.get("CUSTOMER");
  const deliveryUserId = createdUsers.get("DELIVERY_PARTNER");
  if (!vendorId || !customerId || !deliveryUserId) throw new Error("Missing required demo account roles.");
  const seller = await prisma.seller.upsert({
    where: { userId: vendorId },
    create: { userId: vendorId, storeName: "Demo Farm", slug: "demo-farm", description: "A local-only sample farm for testing KhetBazaar.", status: "APPROVED", verifiedAt: new Date() },
    update: { storeName: "Demo Farm", slug: "demo-farm", status: "APPROVED", verifiedAt: new Date() },
  });
  const vegetables = await prisma.category.findUniqueOrThrow({ where: { slug: "vegetables" } });
  await prisma.product.upsert({
    where: { slug: "demo-farm-tomatoes" },
    create: { sellerId: seller.id, categoryId: vegetables.id, name: "Demo Farm Tomatoes", slug: "demo-farm-tomatoes", description: "Sample tomatoes for local UI and cart testing.", unit: "1 kg", pricePaise: 5_000, stock: 50, status: "APPROVED" },
    update: { sellerId: seller.id, categoryId: vegetables.id, status: "APPROVED", pricePaise: 5_000, stock: 50 },
  });
  const pulses = await prisma.category.findUniqueOrThrow({ where: { slug: "pulses" } });
  await prisma.product.upsert({
    where: { slug: "demo-pending-chickpeas" },
    create: { sellerId: seller.id, categoryId: pulses.id, name: "Demo Pending Chickpeas", slug: "demo-pending-chickpeas", description: "Sample pending product for local admin moderation testing.", unit: "1 kg", pricePaise: 12_000, stock: 20, status: "PENDING" },
    update: { sellerId: seller.id, categoryId: pulses.id, status: "PENDING", pricePaise: 12_000, stock: 20 },
  });
  await prisma.deliveryPartner.upsert({
    where: { userId: deliveryUserId },
    create: { userId: deliveryUserId, vehicleType: "Bicycle (demo)", status: "APPROVED", verifiedAt: new Date(), available: true },
    update: { vehicleType: "Bicycle (demo)", status: "APPROVED", verifiedAt: new Date(), available: true },
  });
  const existingAddress = await prisma.address.findFirst({ where: { userId: customerId, label: "Demo Home" } });
  if (existingAddress) await prisma.address.update({ where: { id: existingAddress.id }, data: { line1: "1 Demo Street", city: "Pune", state: "Maharashtra", pinCode: "411001", isDefault: true } });
  else await prisma.address.create({ data: { userId: customerId, label: "Demo Home", line1: "1 Demo Street", city: "Pune", state: "Maharashtra", pinCode: "411001", isDefault: true } });
  await prisma.cart.upsert({ where: { customerId }, create: { customerId }, update: {} });
  console.log("Created five local demo roles, an approved sample vendor/product, a customer address, and a demo delivery profile. Passwords are stored as local scrypt hashes.");
}

main().catch(error => { console.error(error instanceof Error ? error.message : "Local demo seed failed"); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
