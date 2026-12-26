import { describe, expect, test } from "vitest";
import {
  getGroupLabel,
  getRowTimeLabel,
  getTaskGroupId,
  groupTasks,
} from "../../src/utils/taskGroups.js";
import { makeTask } from "../helpers/testData.js";

const NOW = new Date("2026-12-25T12:00:00+05:30");

describe("getTaskGroupId", () => {
  test.each([
    ["one second ago", "2026-12-25T11:59:59+05:30", "overdue"],
    ["exactly now", "2026-12-25T12:00:00+05:30", "today"],
    ["at the end of today", "2026-12-25T23:59:59+05:30", "today"],
    ["at midnight tonight", "2026-12-26T00:00:00+05:30", "tomorrow"],
    ["at the end of tomorrow", "2026-12-26T23:59:59+05:30", "tomorrow"],
    ["the day after tomorrow", "2026-12-27T00:00:00+05:30", "upcoming"],
    ["yesterday", "2026-12-24T23:59:00+05:30", "overdue"],
    ["never", null, "noDate"],
  ])("a task due %s", (description, dueDate, expectedGroup) => {
    expect(getTaskGroupId(makeTask({ dueDate }), NOW)).toBe(expectedGroup);
  });

  test("a completed task is always in Completed, even when it is late", () => {
    const task = makeTask({ status: "COMPLETED", dueDate: "2026-12-01T10:00:00+05:30" });

    expect(getTaskGroupId(task, NOW)).toBe("completed");
  });

  test("moves from Tomorrow to Today at midnight in India", () => {
    const task = makeTask({ dueDate: "2026-12-26T10:00:00+05:30" });

    expect(getTaskGroupId(task, new Date("2026-12-25T23:59:59+05:30"))).toBe("tomorrow");
    expect(getTaskGroupId(task, new Date("2026-12-26T00:00:00+05:30"))).toBe("today");
  });
});

test("groupTasks keeps the order and creates every group, even empty ones", () => {
  const first = makeTask({ id: "first" });
  const second = makeTask({ id: "second" });
  const completed = makeTask({ id: "completed", status: "COMPLETED" });

  expect(groupTasks([first, completed, second], NOW)).toEqual({
    overdue: [],
    today: [],
    tomorrow: [],
    upcoming: [],
    noDate: [first, second],
    completed: [completed],
  });
});

test("getGroupLabel returns the name of a group", () => {
  expect(getGroupLabel("noDate")).toBe("No date");
});

describe("getRowTimeLabel", () => {
  test.each([
    ["overdue", "2026-12-24T10:30:00+05:30", "24 Dec · 10:30 AM"],
    ["today", "2026-12-25T17:30:00+05:30", "5:30 PM"],
    ["tomorrow", "2026-12-26T23:59:00+05:30", ""], // no time was chosen
    ["upcoming", "2027-01-03T23:59:00+05:30", "3 Jan 2027"],
    ["noDate", null, ""],
  ])("in the group %s", (groupId, dueDate, expected) => {
    const label = getRowTimeLabel(makeTask({ dueDate }), groupId, NOW);

    // JavaScript may put a special narrow space before AM/PM.
    expect(label.replace(/\s/g, " ")).toBe(expected);
  });
});
