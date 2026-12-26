// Checks the files that Vercel uses. Nothing is deployed and no network is used.
import { readFileSync } from "node:fs";
import { Server } from "node:net";
import { afterEach, describe, expect, test, vi } from "vitest";

function readProjectFile(path) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

const vercelConfig = JSON.parse(readProjectFile("vercel.json"));
const backendPackage = JSON.parse(readProjectFile("backend/package.json"));
const frontendPackage = JSON.parse(readProjectFile("frontend/package.json"));
const { frontend, backend } = vercelConfig.services;

afterEach(() => {
  vi.restoreAllMocks();
});

test("the entry file exports the Express app without starting a server", async () => {
  const listen = vi.spyOn(Server.prototype, "listen");
  // Forget earlier imports, so the file really runs again.
  vi.resetModules();

  const entryFile = new URL(`../../${backend.root}${backend.entrypoint}`, import.meta.url);
  const { default: app } = await import(entryFile.href);

  // An Express app is a function that handles requests.
  expect(app).toBeTypeOf("function");
  expect(app.handle).toBeTypeOf("function");
  expect(listen).not.toHaveBeenCalled();
});

test("/api goes to the backend first, and everything else to the frontend", () => {
  expect(vercelConfig.rewrites).toEqual([
    { source: "/api/(.*)", destination: { service: "backend" } },
    { source: "/(.*)", destination: { service: "frontend" } },
  ]);
});

describe("builds", () => {
  test("use the existing build scripts and Node 24", () => {
    expect(frontend.buildCommand).toBe("npm run build");
    expect(backend.buildCommand).toBe("npm run build");
    expect(frontendPackage.engines.node).toBe("24.x");
    expect(backendPackage.engines.node).toBe("24.x");
  });

  test("create the Prisma Client but never change the database", () => {
    expect(backendPackage.scripts.build).toBe("prisma generate");

    // npm also runs these scripts by itself during an installation or build.
    const automaticScripts = [
      "preinstall",
      "install",
      "postinstall",
      "prepare",
      "prebuild",
      "postbuild",
    ];
    for (const { scripts } of [backendPackage, frontendPackage]) {
      for (const name of automaticScripts) {
        expect(scripts).not.toHaveProperty(name);
      }
    }
  });
});

describe("security headers of the website", () => {
  const headers = Object.fromEntries(
    frontend.headers[0].headers.map((header) => [header.key, header.value])
  );

  test("apply to every page and protect against common attacks", () => {
    expect(frontend.headers[0].source).toBe("/(.*)");
    expect(headers).toMatchObject({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      // Google's sign-in needs the address of the website, and its popup must reach the page.
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    });
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  });

  test("allow Google's sign-in, and no other website", () => {
    const policy = headers["Content-Security-Policy"];
    expect(policy).toContain("connect-src 'self' https://accounts.google.com/gsi/;");
    expect(policy).toContain("frame-src https://accounts.google.com/gsi/;");

    for (const address of policy.match(/https?:\S+/g)) {
      expect(address).toMatch(/^https:\/\/accounts\.google\.com\/gsi\//);
    }
    expect(policy).not.toMatch(/\*|'unsafe-eval'/);
  });

  test("allow only script files, so index.html contains no script code", () => {
    expect(headers["Content-Security-Policy"]).toContain(
      "script-src 'self' https://accounts.google.com/gsi/client;"
    );

    const page = readProjectFile("frontend/index.html");
    const scripts = [...page.matchAll(/<script([^>]*)>([^<]*)<\/script>/g)];
    expect(scripts).toHaveLength(2);
    for (const [, attributes, code] of scripts) {
      expect(attributes).toContain('src="/');
      expect(code).toBe("");
    }
  });
});

test.each(["backend/.env.example", "frontend/.env.example"])(
  "%s contains no real database address",
  (path) => {
    const databaseAddresses = readProjectFile(path).match(/postgres(ql)?:\/\/\S+/g) || [];

    for (const address of databaseAddresses) {
      expect(address).toContain("USER:PASSWORD@HOST/DATABASE");
    }
  }
);
