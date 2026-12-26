import { Prisma } from "../../generated/prisma/index.js";

// Valid example IDs. They never belong to real records.
export const TASK_ID = "11111111-1111-4111-8111-111111111111";
export const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";
export const SUBTASK_ID = "33333333-3333-4333-8333-333333333333";

export const USER_ID = "44444444-4444-4444-8444-444444444444";
export const OTHER_USER_ID = "55555555-5555-4555-8555-555555555555";

// A valid session, as findSessionUser() in sessions.js loads it.
export function makeSession({ userId = USER_ID, ...changes } = {}) {
  return {
    expiresAt: new Date("2100-01-01T00:00:00.000Z"),
    user: { id: userId, email: "asha@gmail.com", name: "Asha" },
    ...changes,
  };
}

// Creates a complete task, as Prisma would return it.
// Pass only the fields that matter for your test:
//   makeTask({ title: "Buy milk", status: "COMPLETED" })
export function makeTask(changes = {}) {
  return {
    id: TASK_ID,
    title: "Example task",
    description: null,
    status: "PENDING",
    priority: "MEDIUM",
    isStarred: false,
    dueDate: null,
    completedAt: null,
    createdAt: new Date("2026-01-01T06:00:00.000Z"),
    updatedAt: new Date("2026-01-01T06:00:00.000Z"),
    userId: USER_ID,
    categoryId: null,
    category: null,
    subtasks: [],
    ...changes,
  };
}

// Prisma returns the number of tasks inside "_count".
export function makeCategory({ taskCount = 0, ...changes } = {}) {
  return {
    id: CATEGORY_ID,
    name: "Work",
    color: "#6366F1",
    createdAt: new Date("2026-01-01T06:00:00.000Z"),
    updatedAt: new Date("2026-01-01T06:00:00.000Z"),
    _count: { tasks: taskCount },
    ...changes,
  };
}

export function makeSubtask(changes = {}) {
  return {
    id: SUBTASK_ID,
    title: "Example subtask",
    isCompleted: false,
    createdAt: new Date("2026-01-01T06:00:00.000Z"),
    taskId: TASK_ID,
    ...changes,
  };
}

// The kind of error Prisma throws for known problems.
// P2002 = duplicate value, P2003 = missing related record, P2025 = record not found.
export function makePrismaError(code) {
  return new Prisma.PrismaClientKnownRequestError("Internal Prisma details", {
    code,
    clientVersion: "test",
  });
}
