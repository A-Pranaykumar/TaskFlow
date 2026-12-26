import { describe, expect, test } from "vitest";
import {
  getDueTodayCondition,
  getOverdueCondition,
  getTodayRangeInKolkata,
  isTaskOverdue,
} from "../../src/utils/taskDateHelpers.js";

// India is 5 hours and 30 minutes ahead of UTC,
// so a new day in India starts at 18:30 UTC.
describe("getTodayRangeInKolkata", () => {
  test("one millisecond before midnight in India is still the old day", () => {
    const range = getTodayRangeInKolkata(new Date("2026-12-24T18:29:59.999Z"));

    expect(range.startOfToday).toEqual(new Date("2026-12-24T00:00:00+05:30"));
    expect(range.startOfTomorrow).toEqual(new Date("2026-12-25T00:00:00+05:30"));
  });

  test("exactly midnight in India is the new day", () => {
    const range = getTodayRangeInKolkata(new Date("2026-12-24T18:30:00.000Z"));

    expect(range.startOfToday).toEqual(new Date("2026-12-25T00:00:00+05:30"));
    expect(range.startOfTomorrow).toEqual(new Date("2026-12-26T00:00:00+05:30"));
  });

  test("works on New Year's Eve", () => {
    const range = getTodayRangeInKolkata(new Date("2026-12-31T12:00:00+05:30"));

    expect(range.startOfTomorrow).toEqual(new Date("2027-01-01T00:00:00+05:30"));
  });

  test("works on 29 February", () => {
    const range = getTodayRangeInKolkata(new Date("2028-02-29T12:00:00+05:30"));

    expect(range.startOfToday).toEqual(new Date("2028-02-29T00:00:00+05:30"));
    expect(range.startOfTomorrow).toEqual(new Date("2028-03-01T00:00:00+05:30"));
  });
});

describe("database conditions", () => {
  const now = new Date("2026-12-25T12:00:00+05:30");

  test("due today includes the start of today but not the start of tomorrow", () => {
    expect(getDueTodayCondition(now)).toEqual({
      dueDate: {
        gte: new Date("2026-12-25T00:00:00+05:30"),
        lt: new Date("2026-12-26T00:00:00+05:30"),
      },
    });
  });

  test("overdue means due before now and not completed", () => {
    expect(getOverdueCondition(now)).toEqual({
      dueDate: { lt: now },
      status: { not: "COMPLETED" },
    });
  });
});

describe("isTaskOverdue", () => {
  const now = new Date("2026-12-25T12:00:00+05:30");
  const oneMillisecondAgo = new Date(now.getTime() - 1);
  const inOneMillisecond = new Date(now.getTime() + 1);

  test.each([
    ["was due a moment ago", oneMillisecondAgo, "PENDING", true],
    ["is in progress but late", oneMillisecondAgo, "IN_PROGRESS", true],
    ["is due exactly now", now, "PENDING", false],
    ["is due in a moment", inOneMillisecond, "PENDING", false],
    ["is late but completed", oneMillisecondAgo, "COMPLETED", false],
    ["has no due date", null, "PENDING", false],
  ])("a task that %s", (description, dueDate, status, expected) => {
    expect(isTaskOverdue({ dueDate, status }, now)).toBe(expected);
  });
});
