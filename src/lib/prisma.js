import "dotenv/config";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const globalForPrisma = globalThis;

// const pool = new pg.Pool({
//   connectionString: process.env.DATABASE_URL,
//   max: 10, // Allows up to 10 database queries to run in parallel
// });

// const adapter = new PrismaPg(pool);
// const prisma = new PrismaClient({ adapter });

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const prisma = globalForPrisma.prisma || new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export default prisma;
