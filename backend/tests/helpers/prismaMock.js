import { vi } from "vitest";

// A fake version of the Prisma Client. It never talks to a database.
//
// A test prepares the answer it needs, for example:
//   prismaMock.task.findMany.mockResolvedValue([makeTask()]);
//
// A call without a prepared answer throws an error and makes the test fail.

let unexpectedCalls = [];

function createDatabaseMethod(name) {
  return vi.fn(async () => {
    unexpectedCalls.push(name);
    throw new Error(`${name} was called, but this test did not prepare an answer for it.`);
  });
}

// The Prisma methods used by the controllers.
function createModelMock(modelName) {
  return {
    findMany: createDatabaseMethod(`${modelName}.findMany`),
    findUnique: createDatabaseMethod(`${modelName}.findUnique`),
    findFirst: createDatabaseMethod(`${modelName}.findFirst`),
    count: createDatabaseMethod(`${modelName}.count`),
    create: createDatabaseMethod(`${modelName}.create`),
    update: createDatabaseMethod(`${modelName}.update`),
    upsert: createDatabaseMethod(`${modelName}.upsert`),
    delete: createDatabaseMethod(`${modelName}.delete`),
    deleteMany: createDatabaseMethod(`${modelName}.deleteMany`),
  };
}

export const prismaMock = {
  user: createModelMock("user"),
  session: createModelMock("session"),
  task: createModelMock("task"),
  category: createModelMock("category"),
  subtask: createModelMock("subtask"),
  $queryRaw: createDatabaseMethod("$queryRaw"),
};

// Returns the unprepared calls and clears the list for the next test.
export function takeUnexpectedCalls() {
  const calls = unexpectedCalls;
  unexpectedCalls = [];
  return calls;
}
