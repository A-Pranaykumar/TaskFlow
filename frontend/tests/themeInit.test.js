// public/theme-init.js runs before React, so the page never flashes in the wrong color.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { STORAGE_KEYS } from "../src/utils/storage.js";

const code = readFileSync(resolve(import.meta.dirname, "../public/theme-init.js"), "utf8");

// Runs the file like a normal <script>, with a pretended system setting.
function runScript({ prefersDark }) {
  const fakeWindow = { matchMedia: () => ({ matches: prefersDark }) };
  new Function("window", code)(fakeWindow);
  return document.documentElement.dataset.theme;
}

afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.theme;
});

test.each([
  ["light", true, "light"],
  ["dark", false, "dark"],
  ["system", true, "dark"],
  [null, true, "dark"],
  [null, false, "light"],
])("saved theme %s with dark system %s gives %s", (savedTheme, prefersDark, expected) => {
  if (savedTheme) {
    // The same name that the app itself uses.
    localStorage.setItem(STORAGE_KEYS.theme, savedTheme);
  }

  expect(runScript({ prefersDark })).toBe(expected);
});

test("uses the light theme when the browser blocks storage", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("Blocked");
  });

  expect(runScript({ prefersDark: true })).toBe("light");
});
