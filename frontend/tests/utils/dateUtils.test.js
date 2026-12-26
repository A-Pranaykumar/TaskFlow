import { describe, expect, test } from "vitest";
import {
  addDaysToKey,
  buildDueDateIso,
  formatDateKey,
  formatDueLabel,
  formatLongDate,
  formatShortDate,
  formatTime,
  getDateKey,
  getDaysBetweenKeys,
  getTimeValue,
  hasSpecificTime,
  isUsableDateKey,
} from "../../src/utils/dateUtils.js";

// Friday, 25 December 2026, 12:00 in India.
const NOW = new Date("2026-12-25T12:00:00+05:30");

// JavaScript may put a special narrow space before AM/PM. Make it a normal space.
function withNormalSpaces(text) {
  return text.replace(/\s/g, " ");
}

describe("the day and time in India", () => {
  // India is 5 hours and 30 minutes ahead of UTC, so its day starts at 18:30 UTC.
  test.each([
    ["one second before midnight", "2026-12-24T18:29:59Z", "2026-12-24", "23:59"],
    ["exactly midnight", "2026-12-24T18:30:00Z", "2026-12-25", "00:00"],
    ["New Year", "2026-12-31T18:30:00Z", "2027-01-01", "00:00"],
  ])("%s", (description, utcTime, expectedKey, expectedTime) => {
    expect(getDateKey(new Date(utcTime))).toBe(expectedKey);
    expect(getTimeValue(new Date(utcTime))).toBe(expectedTime);
  });
});

describe("calculating with days", () => {
  test.each([
    ["2026-12-25", 1, "2026-12-26"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2028-02-28", 1, "2028-02-29"], // leap year
    ["2027-02-28", 1, "2027-03-01"], // normal year
    ["2027-01-01", -1, "2026-12-31"],
    ["2026-12-25", 0, "2026-12-25"],
  ])("%s plus %i days is %s", (dateKey, days, expected) => {
    expect(addDaysToKey(dateKey, days)).toBe(expected);
  });

  test("counts the days between two dates", () => {
    expect(getDaysBetweenKeys("2026-12-25", "2027-01-01")).toBe(7);
    expect(getDaysBetweenKeys("2026-12-25", "2026-12-24")).toBe(-1);
    expect(getDaysBetweenKeys("2026-12-25", "2026-12-25")).toBe(0);
  });
});

describe("isUsableDateKey", () => {
  test.each([
    ["2000-01-01", true],
    ["2099-12-31", true],
    ["1999-12-31", false],
    ["2100-01-01", false],
    ["0002-12-25", false], // the user is still typing the year
    ["12026-12-25", false],
    ["", false],
  ])("%s -> %s", (dateKey, expected) => {
    expect(isUsableDateKey(dateKey)).toBe(expected);
  });
});

describe("buildDueDateIso", () => {
  test("turns India time into UTC", () => {
    expect(buildDueDateIso("2026-12-25", "14:30")).toBe("2026-12-25T09:00:00.000Z");
  });

  test("just after midnight in India is still the previous day in UTC", () => {
    expect(buildDueDateIso("2026-12-25", "00:00")).toBe("2026-12-24T18:30:00.000Z");
  });

  test("without a time, the task is due at the end of the day", () => {
    const dueDate = buildDueDateIso("2026-12-25", "");

    expect(dueDate).toBe("2026-12-25T18:29:00.000Z");
    expect(hasSpecificTime(dueDate)).toBe(false);
  });
});

test("hasSpecificTime is true when a time was chosen", () => {
  expect(hasSpecificTime("2026-12-25T23:58:00+05:30")).toBe(true);
  expect(hasSpecificTime("2026-12-25T00:00:00+05:30")).toBe(true);
});

test.each([
  ["2026-12-25T00:00:00+05:30", "12:00 AM"],
  ["2026-12-25T10:30:00+05:30", "10:30 AM"],
  ["2026-12-25T12:00:00+05:30", "12:00 PM"],
  ["2026-12-25T17:05:00+05:30", "5:05 PM"],
])("formatTime shows %s as %s", (isoString, expected) => {
  expect(withNormalSpaces(formatTime(isoString))).toBe(expected);
});

describe("formatDueLabel", () => {
  test.each([
    ["2026-12-25", "Today"],
    ["2026-12-26", "Tomorrow"],
    ["2026-12-24", "Yesterday"],
    ["2026-12-27", "Sunday"],
    ["2026-12-31", "Thursday"],
    ["2027-01-01", "1 Jan 2027"], // 7 days away, and another year
    ["2026-12-23", "23 Dec"],
  ])("%s is shown as %s", (dateKey, expected) => {
    expect(formatDueLabel(buildDueDateIso(dateKey, ""), NOW)).toBe(expected);
  });

  test("adds the time when one was chosen", () => {
    const label = formatDueLabel(buildDueDateIso("2026-12-26", "17:30"), NOW);

    expect(withNormalSpaces(label)).toBe("Tomorrow, 5:30 PM");
  });
});

test("formatShortDate adds the year only when it is a different year", () => {
  expect(formatShortDate(buildDueDateIso("2026-12-25", ""), NOW)).toBe("Today");
  expect(formatShortDate(buildDueDateIso("2026-12-03", ""), NOW)).toBe("3 Dec");
  expect(formatShortDate(buildDueDateIso("2027-01-03", ""), NOW)).toBe("3 Jan 2027");
});

// The UI never creates such dates, but an old record can still contain one.
test.each([
  ["0050-01-01T10:30:00.000Z", "1 Jan 0050"],
  ["2100-01-01T10:30:00.000Z", "1 Jan 2100"],
  ["9999-12-31T23:59:00.000Z", "10000-01-01"],
])("the unsupported date %s is shown without a crash", (isoString, expected) => {
  expect(formatShortDate(isoString, NOW)).toBe(expected);
  expect(formatDueLabel(isoString, NOW)).toContain(expected);
});

test("formats full dates and custom patterns", () => {
  expect(formatLongDate(NOW)).toBe("Friday, 25 December");
  expect(formatDateKey("2026-12-25", "EEE")).toBe("Fri");
});
