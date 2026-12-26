import { describe, expect, test } from "vitest";
import { readSettings as readAllSettings } from "../../src/config/settings.js";

// Invented addresses. Names ending in ".invalid" never exist on the internet.
const DATABASE_URL = "postgresql://user:secret-password@database.invalid/taskflow";
const GOOGLE_CLIENT_ID = "123-abc.apps.googleusercontent.com";

// Every test starts with a valid client ID.
function readSettings(env) {
  return readAllSettings({ GOOGLE_CLIENT_ID, ...env });
}

const production = { NODE_ENV: "production", DATABASE_URL };

describe("during development", () => {
  test("only DATABASE_URL and GOOGLE_CLIENT_ID are needed", () => {
    expect(readSettings({ DATABASE_URL })).toEqual({
      port: 5000,
      isProduction: false,
      googleClientId: GOOGLE_CLIENT_ID,
      allowedOrigins: ["http://localhost:5173"],
      database: {
        connectionString: DATABASE_URL,
        connectionTimeoutMillis: 10000,
        query_timeout: 10000,
      },
    });
  });

  test("a local database is allowed", () => {
    const localUrl = "postgres://user:password@localhost:5432/taskflow";

    expect(readSettings({ DATABASE_URL: localUrl }).database.connectionString).toBe(localUrl);
  });
});

describe("in production", () => {
  test.each([
    ["NODE_ENV=production", { NODE_ENV: "production" }],
    ["a Vercel production deployment", { VERCEL_ENV: "production" }],
    ["a Vercel preview", { VERCEL_ENV: "preview" }],
  ])("%s never falls back to localhost", (description, env) => {
    expect(readSettings({ ...env, DATABASE_URL })).toMatchObject({
      allowedOrigins: [],
      // Cookies then need HTTPS.
      isProduction: true,
    });
  });

  test.each([
    "postgresql://user:password@localhost/taskflow",
    "postgresql://user:password@127.0.0.1:5432/taskflow",
    "postgresql://user:password@[::1]/taskflow",
  ])("rejects the local database %s", (localUrl) => {
    expect(() => readSettings({ ...production, DATABASE_URL: localUrl })).toThrow(
      "DATABASE_URL must not point to localhost in production"
    );
  });

  test.each(["http://localhost:5173", "https://localhost", "http://tasks.example.com"])(
    "rejects the frontend address %s",
    (CLIENT_URL) => {
      expect(() => readSettings({ ...production, CLIENT_URL })).toThrow(
        "CLIENT_URL must use https and must not point to localhost in production"
      );
    }
  );
});

test.each([undefined, "", "123-abc", "https://example.com"])(
  "rejects the Google client ID %s",
  (clientId) => {
    expect(() => readSettings({ DATABASE_URL, GOOGLE_CLIENT_ID: clientId })).toThrow(
      "GOOGLE_CLIENT_ID must be set and end with .apps.googleusercontent.com"
    );
  }
);

describe("CLIENT_URL", () => {
  test("can list several addresses, with or without a slash at the end", () => {
    const CLIENT_URL = "https://tasks.example.com/, https://www.example.com";

    expect(readSettings({ ...production, CLIENT_URL }).allowedOrigins).toEqual([
      "https://tasks.example.com",
      "https://www.example.com",
    ]);
  });

  test.each([
    "*",
    "tasks.example.com",
    "ftp://example.com",
    "https://example.com/app",
    "https://a.com,",
  ])('rejects "%s"', (CLIENT_URL) => {
    expect(() => readSettings({ DATABASE_URL, CLIENT_URL })).toThrow(
      "CLIENT_URL must contain addresses like https://example.com"
    );
  });
});

describe("PORT", () => {
  test("is used when it is valid", () => {
    expect(readSettings({ DATABASE_URL, PORT: "8080" }).port).toBe(8080);
  });

  test.each(["abc", "-1", "65536", "80.5"])('rejects "%s"', (PORT) => {
    expect(() => readSettings({ DATABASE_URL, PORT })).toThrow("PORT must be a number");
  });
});

describe("problems", () => {
  test.each([undefined, ""])("a missing DATABASE_URL (%j) is reported", (value) => {
    expect(() => readSettings({ DATABASE_URL: value })).toThrow("DATABASE_URL is not set");
  });

  test("all problems are reported at once", () => {
    expect(() => readSettings({ PORT: "abc", CLIENT_URL: "*" })).toThrow(
      /PORT must be.*DATABASE_URL is not set.*CLIENT_URL must contain/
    );
  });

  test("a wrong DATABASE_URL is never shown, because it contains a password", () => {
    let message = "";
    try {
      readSettings({ DATABASE_URL: "mysql://user:secret-password@database.invalid/taskflow" });
    } catch (error) {
      message = error.message;
    }

    expect(message).toContain("DATABASE_URL must be a PostgreSQL address");
    expect(message).not.toContain("secret-password");
    expect(message).not.toContain("database.invalid");
  });
});
