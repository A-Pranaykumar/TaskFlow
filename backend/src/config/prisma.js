import { PrismaPg } from "@prisma/adapter-pg";
// The generated client lives outside node_modules (see "output" in schema.prisma).
// ES Modules cannot import a folder, so we point at its index.js file directly.
import { PrismaClient } from "../../generated/prisma/index.js";
import { settings } from "./settings.js";

// Prisma 7 talks to PostgreSQL through a driver adapter (here: the "pg" package).
// settings.js has already checked the address and adds the timeouts.
const adapter = new PrismaPg(settings.database);

// One shared Prisma Client for the whole app.
// Every file that needs the database imports this same instance,
// so we don't open a new connection pool on every request.
const prisma = new PrismaClient({ adapter });

export default prisma;
