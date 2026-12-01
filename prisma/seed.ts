import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const categories = [
  ["Vegetables", "vegetables"],
  ["Fruits", "fruits"],
  ["Dairy", "dairy"],
  ["Grains & Rice", "grains-rice"],
  ["Pulses", "pulses"],
  ["Spices", "spices"],
  ["Honey & Eggs", "honey-eggs"],
  ["Farm Boxes", "farm-boxes"],
] as const;

async function main() {
  const target = process.env.FARMSETU_ENV;
  if (target !== "development" && target !== "staging") {
    throw new Error("Refusing to seed: set FARMSETU_ENV=development or FARMSETU_ENV=staging explicitly.");
  }
  if (process.env.NODE_ENV === "production" && target !== "staging") {
    throw new Error("Refusing to run the development seed in production.");
  }
  for (const [name, slug] of categories) {
    await prisma.category.upsert({ where: { slug }, create: { name, slug }, update: { name, active: true } });
  }
  console.log(`Seeded ${categories.length} marketplace categories. No users, credentials, or transactions were created.`);
}

main().catch(error => {
  console.error("Development seed failed", error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
