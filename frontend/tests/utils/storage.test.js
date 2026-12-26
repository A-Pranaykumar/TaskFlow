import { afterEach, describe, expect, test, vi } from "vitest";
import { readStorage, readStoredObject, writeStorage } from "../../src/utils/storage.js";

afterEach(() => {
  vi.restoreAllMocks();
});

test("saves and reads a value", () => {
  writeStorage("color", "blue");

  expect(readStorage("color")).toBe("blue");
  expect(readStorage("unknown")).toBeNull();
});

test("does not crash when the browser blocks localStorage", () => {
  function blockStorage() {
    throw new Error("Storage is blocked");
  }
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blockStorage);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blockStorage);

  expect(() => writeStorage("color", "blue")).not.toThrow();
  expect(readStorage("color")).toBeNull();
  expect(readStoredObject("groups")).toBeNull();
});

describe("readStoredObject", () => {
  test("reads an object that was saved as JSON", () => {
    writeStorage("groups", JSON.stringify({ completed: true }));

    expect(readStoredObject("groups")).toEqual({ completed: true });
  });

  test.each([
    ["broken JSON", "{oops"],
    ["a number", "5"],
    ["text", '"hello"'],
    ["null", "null"],
  ])("returns null for %s", (description, storedValue) => {
    writeStorage("groups", storedValue);

    expect(readStoredObject("groups")).toBeNull();
  });

  test("returns null when nothing is stored", () => {
    expect(readStoredObject("groups")).toBeNull();
  });
});
