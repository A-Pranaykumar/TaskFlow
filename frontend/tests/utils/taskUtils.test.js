import { describe, expect, test } from "vitest";
import {
  applyTaskChanges,
  doesTaskMatchSearch,
  getPriorityLabel,
  getSubtaskProgress,
  getTodayProgress,
  isTaskDueOn,
  isTaskOverdue,
  sortTasks,
} from "../../src/utils/taskUtils.js";
import { makeCategory, makeSubtask, makeTask } from "../helpers/testData.js";

const NOW = new Date("2026-12-25T12:00:00+05:30");

describe("isTaskOverdue", () => {
  test.each([
    ["due a moment ago", { dueDate: "2026-12-25T11:59:59.999+05:30" }, true],
    ["due exactly now", { dueDate: "2026-12-25T12:00:00+05:30" }, false],
    ["due later", { dueDate: "2026-12-25T12:00:01+05:30" }, false],
    ["late but completed", { dueDate: "2026-12-01T10:00:00Z", status: "COMPLETED" }, false],
    ["without a due date", { dueDate: null }, false],
  ])("a task %s", (description, changes, expected) => {
    expect(isTaskOverdue(makeTask(changes), NOW)).toBe(expected);
  });
});

test("isTaskDueOn uses the day in India", () => {
  // 19:00 UTC on 24 December is already 25 December in India.
  const task = makeTask({ dueDate: "2026-12-24T19:00:00Z" });

  expect(isTaskDueOn(task, "2026-12-25")).toBe(true);
  expect(isTaskDueOn(task, "2026-12-24")).toBe(false);
  expect(isTaskDueOn(makeTask(), "2026-12-25")).toBe(false);
});

test("getPriorityLabel returns a readable name", () => {
  expect(getPriorityLabel("URGENT")).toBe("Urgent");
  expect(getPriorityLabel("UNKNOWN")).toBe("UNKNOWN");
});

describe("progress", () => {
  test("counts and rounds completed subtasks", () => {
    const subtasks = [
      makeSubtask({ id: "1", isCompleted: true }),
      makeSubtask({ id: "2", isCompleted: true }),
      makeSubtask({ id: "3" }),
    ];

    expect(getSubtaskProgress({ subtasks })).toEqual({ total: 3, completed: 2, percentage: 67 });
  });

  test("is 0% without subtasks", () => {
    expect(getSubtaskProgress(makeTask())).toEqual({ total: 0, completed: 0, percentage: 0 });
  });

  test("today's progress ignores tasks of other days", () => {
    const tasks = [
      makeTask({ dueDate: "2026-12-25T09:00:00+05:30", status: "COMPLETED" }),
      makeTask({ dueDate: "2026-12-25T23:59:00+05:30" }),
      makeTask({ dueDate: "2026-12-26T00:00:00+05:30", status: "COMPLETED" }),
      makeTask({ dueDate: null }),
    ];

    expect(getTodayProgress(tasks, NOW)).toEqual({ total: 2, completed: 1, percentage: 50 });
    expect(getTodayProgress([], NOW)).toEqual({ total: 0, completed: 0, percentage: 0 });
  });
});

describe("applyTaskChanges", () => {
  const work = makeCategory({ id: "work", name: "Work" });

  test("changes a copy, not the original task", () => {
    const task = makeTask({ title: "Old" });

    expect(applyTaskChanges(task, { title: "New" }, []).title).toBe("New");
    expect(task.title).toBe("Old");
  });

  test("adds and removes the full category", () => {
    const taskWithCategory = applyTaskChanges(makeTask(), { categoryId: "work" }, [work]);
    expect(taskWithCategory.category).toEqual(work);

    const taskWithout = applyTaskChanges(taskWithCategory, { categoryId: null }, [work]);
    expect(taskWithout.category).toBeNull();
  });

  test("keeps the category when something else changes", () => {
    const task = makeTask({ categoryId: "work", category: work });

    expect(applyTaskChanges(task, { title: "New" }, []).category).toEqual(work);
  });
});

describe("doesTaskMatchSearch", () => {
  const task = makeTask({
    title: "Buy milk",
    description: "Two bottles",
    category: makeCategory({ name: "Shopping" }),
    subtasks: [makeSubtask({ title: "Find a bag" })],
  });

  test.each(["milk", "MILK", "  milk  ", "bottles", "shopping", "bag"])('finds "%s"', (text) => {
    expect(doesTaskMatchSearch(task, text)).toBe(true);
  });

  test("does not find other words", () => {
    expect(doesTaskMatchSearch(task, "bread")).toBe(false);
    // An empty description must not be searchable as the word "null".
    expect(doesTaskMatchSearch(makeTask({ description: null }), "null")).toBe(false);
  });
});

describe("sortTasks", () => {
  function getIds(tasks) {
    return tasks.map((task) => task.id);
  }

  test("by due time: soonest first, no date last, newest first when equal", () => {
    const tasks = [
      makeTask({ id: "no-date" }),
      makeTask({ id: "later", dueDate: "2026-12-27T10:00:00Z" }),
      makeTask({ id: "old", dueDate: "2026-12-26T10:00:00Z", createdAt: "2026-01-01T00:00:00Z" }),
      makeTask({ id: "new", dueDate: "2026-12-26T10:00:00Z", createdAt: "2026-01-02T00:00:00Z" }),
    ];

    expect(getIds(sortTasks(tasks, "dueTime"))).toEqual(["new", "old", "later", "no-date"]);
  });

  test("by priority: most important first, then by due time", () => {
    const tasks = [
      makeTask({ id: "low", priority: "LOW" }),
      makeTask({ id: "high-no-date", priority: "HIGH" }),
      makeTask({ id: "medium", priority: "MEDIUM" }),
      makeTask({ id: "high-dated", priority: "HIGH", dueDate: "2026-12-26T10:00:00Z" }),
      makeTask({ id: "urgent", priority: "URGENT" }),
    ];

    expect(getIds(sortTasks(tasks, "priority"))).toEqual([
      "urgent",
      "high-dated",
      "high-no-date",
      "medium",
      "low",
    ]);
  });

  test("by recently added, without changing the original list", () => {
    const tasks = [
      makeTask({ id: "old", createdAt: "2026-01-01T00:00:00Z" }),
      makeTask({ id: "new", createdAt: "2026-01-02T00:00:00Z" }),
    ];

    expect(getIds(sortTasks(tasks, "recentlyAdded"))).toEqual(["new", "old"]);
    expect(getIds(tasks)).toEqual(["old", "new"]);
  });
});
