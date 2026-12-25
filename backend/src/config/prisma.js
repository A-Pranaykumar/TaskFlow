import { PrismaPg } from "@prisma/adapter-pg";
// The generated client lives outside node_modules (see "output" in schema.prisma).
// ES Modules cannot import a folder, so we point at its index.js file directly.
import { PrismaClient } from "../../generated/prisma/index.js";

// Fail early with a clear message instead of a confusing connection error later.
// We only check that the value exists. We never print it, because it contains the password.
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is not set");
}

// Prisma 7 talks to PostgreSQL through a driver adapter (here: the "pg" package).
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });

// One shared Prisma Client for the whole app.
// Every file that needs the database imports this same instance,
// so we don't open a new connection pool on every request.
const prisma = new PrismaClient({ adapter });

export default prisma;
