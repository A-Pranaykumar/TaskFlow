import { describe, expect, test } from "vitest";
import {
  checkRequiredText,
  findUnknownFields,
  isPlainObject,
  isValidHexColor,
  isValidUuid,
  parseDateTime,
} from "../../src/utils/validators.js";

describe("isValidUuid", () => {
  test.each(["3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d", "3F2B8C1E-9D4A-4B7E-A1C2-5E6F7A8B9C0D"])(
    "accepts %s",
    (value) => {
      expect(isValidUuid(value)).toBe(true);
    }
  );

  test.each([
    ["an empty text", ""],
    ["a normal word", "abc"],
    ["a missing character", "3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0"],
    ["an extra character", "3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d1"],
    ["a letter that is not hexadecimal", "zf2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d"],
    ["missing dashes", "3f2b8c1e9d4a4b7ea1c25e6f7a8b9c0d"],
    ["a number", 123],
    ["null", null],
    ["undefined", undefined],
  ])("rejects %s", (description, value) => {
    expect(isValidUuid(value)).toBe(false);
  });
});

describe("isValidHexColor", () => {
  test.each(["#6366F1", "#6366f1", "#000000", "#FFFFFF"])("accepts %s", (value) => {
    expect(isValidHexColor(value)).toBe(true);
  });

  test.each([
    ["a missing #", "6366F1"],
    ["the short form", "#FFF"],
    ["too many digits", "#6366F1A"],
    ["a letter that is not hexadecimal", "#GGGGGG"],
    ["a color name", "blue"],
    ["null", null],
    ["a number", 636631],
  ])("rejects %s", (description, value) => {
    expect(isValidHexColor(value)).toBe(false);
  });
});

describe("isPlainObject", () => {
  test("accepts objects, including empty ones", () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject({ title: "Buy milk" })).toBe(true);
  });

  test.each([
    ["an array", []],
    ["null", null],
    ["undefined", undefined],
    ["text", "text"],
    ["a number", 5],
  ])("rejects %s", (description, value) => {
    expect(isPlainObject(value)).toBe(false);
  });
});

describe("findUnknownFields", () => {
  test("returns only the fields that are not allowed", () => {
    const body = { title: "Buy milk", isAdmin: true, id: "1" };

    expect(findUnknownFields(body, ["title"])).toEqual(["isAdmin", "id"]);
  });

  test("returns an empty list when every field is allowed", () => {
    expect(findUnknownFields({ title: "Buy milk" }, ["title", "status"])).toEqual([]);
    expect(findUnknownFields({}, ["title"])).toEqual([]);
  });
});

describe("checkRequiredText", () => {
  test.each([
    ["missing", undefined],
    ["null", null],
    ["a number", 5],
    ["empty", ""],
    ["only spaces", "   "],
    ["only tabs and line breaks", "\t\n"],
  ])("reports an error when the text is %s", (description, value) => {
    expect(checkRequiredText(value, "title", 10)).toBe("title is required and cannot be empty");
  });

  test("accepts text that is exactly as long as allowed", () => {
    expect(checkRequiredText("a".repeat(10), "title", 10)).toBeNull();
  });

  test("rejects text that is one character too long", () => {
    expect(checkRequiredText("a".repeat(11), "title", 10)).toBe(
      "title must be 10 characters or fewer"
    );
  });

  test("does not count spaces around the text", () => {
    expect(checkRequiredText(`  ${"a".repeat(10)}  `, "title", 10)).toBeNull();
  });
});

describe("parseDateTime", () => {
  test.each([
    ["UTC", "2026-12-25T10:30:00.000Z"],
    ["India time", "2026-12-25T16:00:00+05:30"],
    ["a time without seconds", "2026-12-25T10:30Z"],
  ])("understands %s", (description, value) => {
    expect(parseDateTime(value)).toEqual(new Date("2026-12-25T10:30:00.000Z"));
  });

  test("accepts 29 February in a leap year", () => {
    expect(parseDateTime("2028-02-29T10:30:00Z")).toEqual(new Date(Date.UTC(2028, 1, 29, 10, 30)));
  });

  test("checks the day as it was written, before converting the timezone", () => {
    // 1 March in India is still 28 February in UTC.
    expect(parseDateTime("2026-03-01T00:00:00+05:30")).toEqual(
      new Date(Date.UTC(2026, 1, 28, 18, 30))
    );
  });

  test.each([
    ["a missing timezone", "2026-12-25T10:30:00"],
    ["a date without a time", "2026-12-25"],
    ["month 13", "2026-13-25T10:30:00Z"],
    ["day 32", "2026-12-32T10:30:00Z"],
    ["day 0", "2026-12-00T10:30:00Z"],
    ["30 February", "2026-02-30T10:30:00Z"],
    ["31 April", "2026-04-31T10:30:00Z"],
    ["29 February in a normal year", "2027-02-29T10:30:00Z"],
    ["29 February in 2100, which is not a leap year", "2100-02-29T10:30:00Z"],
    ["30 February in India time", "2026-02-30T10:30:00+05:30"],
    ["hour 25", "2026-12-25T25:00:00Z"],
    ["normal words", "tomorrow"],
    ["an empty text", ""],
    ["a number", 1766658600000],
    ["null", null],
    ["undefined", undefined],
  ])("returns null for %s", (description, value) => {
    expect(parseDateTime(value)).toBeNull();
  });
});
