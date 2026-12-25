// This file runs before every test file.
// Its most important job: tests must never reach a real database.

import { afterEach, vi } from "vitest";
import { prismaMock, takeUnexpectedCalls } from "./helpers/prismaMock.js";

// Safety check: stop immediately if this is not the dummy address from vitest.config.js.
// The address itself is never printed, because a real one contains a password.
if (!process.env.DATABASE_URL?.startsWith("postgresql://test:test@127.0.0.1:1/")) {
  throw new Error("Tests stopped: DATABASE_URL is not the dummy test address.");
}

// Vitest moves vi.mock() calls to the top of the file, so these
// replacements are active before any test imports the Express app.

// settings.js imports "dotenv/config", which would load the real .env file.
vi.mock("dotenv/config", () => ({}));

// Every file that imports config/prisma.js receives the fake database instead.
// The real file never runs, so no real Prisma Client is ever created.
vi.mock("../src/config/prisma.js", () => ({ default: prismaMock }));

// Controllers can catch errors, which could hide a forgotten mock.
// So we check after each test and fail it if an unprepared call was made.
afterEach(() => {
  const unexpectedCalls = takeUnexpectedCalls();
  if (unexpectedCalls.length > 0) {
    throw new Error(`Database calls without a prepared answer: ${unexpectedCalls.join(", ")}`);
  }
});
