// Nobody can reach data without a login, or data of another user.
import { describe, expect, test } from "vitest";
import supertest from "supertest";
import app from "../../src/app.js";
import request from "../helpers/request.js";
import { prismaMock } from "../helpers/prismaMock.js";
import {
  CATEGORY_ID,
  OTHER_USER_ID,
  SUBTASK_ID,
  TASK_ID,
  USER_ID,
  makeCategory,
  makePrismaError,
  makeSubtask,
  makeTask,
} from "../helpers/testData.js";

const TASK_URL = `/api/tasks/${TASK_ID}`;
const CATEGORY_URL = `/api/categories/${CATEGORY_ID}`;
const SUBTASK_URL = `/api/subtasks/${SUBTASK_ID}`;

const ALL_ROUTES = [
  ["get", "/api/tasks"],
  ["get", "/api/tasks?search=milk"],
  ["post", "/api/tasks"],
  ["get", TASK_URL],
  ["patch", TASK_URL],
  ["delete", TASK_URL],
  ["get", `${TASK_URL}/subtasks`],
  ["post", `${TASK_URL}/subtasks`],
  ["patch", SUBTASK_URL],
  ["delete", SUBTASK_URL],
  ["get", "/api/categories"],
  ["post", "/api/categories"],
  ["patch", CATEGORY_URL],
  ["delete", CATEGORY_URL],
  ["get", "/api/dashboard/stats"],
  ["get", "/api/unknown"],
];

// The fake database fails the test if one of these requests reaches it.
test.each(ALL_ROUTES)("%s %s needs a login", async (method, path) => {
  const response = await supertest(app)[method](path).set("X-TaskFlow-Request", "1");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ success: false, message: "Please sign in" });
});

test.each([
  ...ALL_ROUTES.filter(([method]) => method !== "get"),
  ["post", "/api/auth/google"],
  ["post", "/api/auth/logout"],
])("%s %s is refused when it comes from another website", async (method, path) => {
  // A browser sends the cookie by itself, but only our website adds the special header.
  const client = supertest(app);
  const response = await client[method](path).set({
    Cookie: "taskflow_session=abc",
    Origin: "https://unknown.example",
  });

  expect(response.status).toBe(403);
});

// ------------------------------------------------------
// A small fake database in which another user owns the records. It answers like the real one:
// a record is only found when ALL conditions of the query match.
// ------------------------------------------------------

const DATA = {
  task: makeTask({ userId: OTHER_USER_ID, title: "Secret task" }),
  category: makeCategory({ userId: OTHER_USER_ID, name: "Secret category" }),
  subtask: { ...makeSubtask({ title: "Secret step" }), task: { userId: OTHER_USER_ID } },
};

function doesMatch(record, where) {
  return Object.entries(where).every(([field, value]) => {
    if (typeof value === "object" && value !== null) {
      return doesMatch(record[field], value);
    }
    return record[field] === value;
  });
}

// Answers for a database in which another user owns the records.
function prepareRecordsOfAnotherUser() {
  for (const [modelName, record] of Object.entries(DATA)) {
    const model = prismaMock[modelName];
    model.findUnique.mockImplementation(async ({ where }) => {
      return doesMatch(record, where) ? record : null;
    });
    for (const method of ["update", "delete"]) {
      model[method].mockImplementation(async ({ where }) => {
        if (!doesMatch(record, where)) {
          throw makePrismaError("P2025");
        }
        return record;
      });
    }
  }
}

describe("records of another user", () => {
  test.each([
    ["get", TASK_URL, undefined, "Task not found"],
    ["patch", TASK_URL, { title: "Mine now" }, "Task not found"],
    ["delete", TASK_URL, undefined, "Task not found"],
    ["get", `${TASK_URL}/subtasks`, undefined, "Task not found"],
    ["post", `${TASK_URL}/subtasks`, { title: "Step" }, "Task not found"],
    ["patch", SUBTASK_URL, { isCompleted: true }, "Subtask not found"],
    ["delete", SUBTASK_URL, undefined, "Subtask not found"],
    ["patch", CATEGORY_URL, { name: "Mine now" }, "Category not found"],
    ["delete", CATEGORY_URL, undefined, "Category not found"],
  ])("%s %s answers as if the record did not exist", async (method, path, body, message) => {
    prepareRecordsOfAnotherUser();

    const response = await request(app)[method](path).send(body);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ success: false, message });
    for (const model of Object.keys(DATA)) {
      expect(prismaMock[model].update).not.toHaveBeenCalled();
      expect(prismaMock[model].delete).not.toHaveBeenCalled();
      expect(prismaMock[model].create).not.toHaveBeenCalled();
    }
  });

  test("a category of another user can't be used for a task", async () => {
    prepareRecordsOfAnotherUser();
    const body = { title: "A", categoryId: CATEGORY_ID };

    const created = await request(app).post("/api/tasks").send(body);
    // Now the task is our own, but the category still is not.
    prismaMock.task.findUnique.mockResolvedValue(makeTask());
    const updated = await request(app).patch(TASK_URL).send(body);

    for (const response of [created, updated]) {
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ success: false, message: "Category not found" });
    }
  });

  test.each(["/api/tasks", "/api/categories"])("the owner can't be sent to %s", async (path) => {
    const response = await request(app)
      .post(path)
      .send({ title: "A", name: "A", userId: OTHER_USER_ID });

    expect(response.status).toBe(400);
    expect(response.body.errors[0]).toContain("userId");
  });
});

describe("lists only contain records of the signed-in user", () => {
  test("tasks, whatever the filter is", async () => {
    prismaMock.task.findMany.mockResolvedValue([]);

    await request(app).get("/api/tasks");
    await request(app).get(`/api/tasks?search=a&view=today&categoryId=${CATEGORY_ID}`);

    for (const [{ where }] of prismaMock.task.findMany.mock.calls) {
      expect(where.userId).toBe(USER_ID);
    }
  });

  test("categories", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);

    await request(app).get("/api/categories");

    expect(prismaMock.category.findMany.mock.calls[0][0].where).toEqual({ userId: USER_ID });
  });
});
