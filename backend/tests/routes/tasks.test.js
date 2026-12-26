import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import request from "../helpers/request.js";
import app from "../../src/app.js";
import { prismaMock } from "../helpers/prismaMock.js";
import {
  CATEGORY_ID,
  TASK_ID,
  USER_ID,
  makePrismaError,
  makeSubtask,
  makeTask,
} from "../helpers/testData.js";

const NOW = new Date("2026-12-25T12:00:00+05:30");

beforeEach(() => {
  // Only the date is fake. Real timers keep working, which Supertest needs.
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ------------------------------------------------------
// GET /api/tasks
// ------------------------------------------------------

describe("GET /api/tasks", () => {
  test("returns an empty list when there are no tasks", async () => {
    prismaMock.task.findMany.mockResolvedValue([]);

    const response = await request(app).get("/api/tasks");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, count: 0, data: [] });
  });

  test("returns tasks with their category, subtasks and overdue flag", async () => {
    const category = { id: CATEGORY_ID, name: "Work", color: "#6366F1" };
    prismaMock.task.findMany.mockResolvedValue([
      makeTask({
        category,
        categoryId: CATEGORY_ID,
        subtasks: [makeSubtask()],
        dueDate: new Date("2026-12-25T11:00:00+05:30"),
      }),
      makeTask({ title: "Later", dueDate: new Date("2026-12-25T13:00:00+05:30") }),
    ]);

    const response = await request(app).get("/api/tasks");

    expect(response.body.count).toBe(2);
    expect(response.body.data[0].category).toEqual(category);
    expect(response.body.data[0].subtasks).toHaveLength(1);
    expect(response.body.data[0].isOverdue).toBe(true);
    expect(response.body.data[1].isOverdue).toBe(false);
  });

  test("loads all tasks, newest first, when nothing is requested", async () => {
    prismaMock.task.findMany.mockResolvedValue([]);

    await request(app).get("/api/tasks");

    expect(prismaMock.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_ID, AND: [] },
        orderBy: [{ createdAt: "desc" }],
      })
    );
  });

  test("searches the title and description, ignoring upper and lower case", async () => {
    prismaMock.task.findMany.mockResolvedValue([]);

    await request(app).get("/api/tasks").query({ search: "  milk " });

    const { where } = prismaMock.task.findMany.mock.calls[0][0];
    expect(where.AND).toEqual([
      {
        OR: [
          { title: { contains: "milk", mode: "insensitive" } },
          { description: { contains: "milk", mode: "insensitive" } },
        ],
      },
    ]);
  });

  test("ignores a search that contains only spaces", async () => {
    prismaMock.task.findMany.mockResolvedValue([]);

    await request(app).get("/api/tasks").query({ search: "   " });

    const { where } = prismaMock.task.findMany.mock.calls[0][0];
    expect(where.AND).toEqual([]);
  });

  test("combines several filters", async () => {
    prismaMock.task.findMany.mockResolvedValue([]);

    await request(app)
      .get("/api/tasks")
      .query({ status: "PENDING", priority: "HIGH", categoryId: CATEGORY_ID });

    const { where } = prismaMock.task.findMany.mock.calls[0][0];
    expect(where.AND).toEqual([
      { status: "PENDING" },
      { priority: "HIGH" },
      { categoryId: CATEGORY_ID },
    ]);
  });

  test("categoryId=none finds tasks without a category", async () => {
    prismaMock.task.findMany.mockResolvedValue([]);

    await request(app).get("/api/tasks").query({ categoryId: "none" });

    const { where } = prismaMock.task.findMany.mock.calls[0][0];
    expect(where.AND).toEqual([{ categoryId: null }]);
  });

  test.each([
    [
      "today",
      {
        dueDate: {
          gte: new Date("2026-12-25T00:00:00+05:30"),
          lt: new Date("2026-12-26T00:00:00+05:30"),
        },
      },
    ],
    ["upcoming", { dueDate: { gte: new Date("2026-12-26T00:00:00+05:30") } }],
    ["overdue", { dueDate: { lt: NOW }, status: { not: "COMPLETED" } }],
    ["starred", { isStarred: true }],
  ])("view=%s uses the right database condition", async (view, expectedCondition) => {
    prismaMock.task.findMany.mockResolvedValue([]);

    await request(app).get("/api/tasks").query({ view });

    const { where } = prismaMock.task.findMany.mock.calls[0][0];
    expect(where.AND).toEqual([expectedCondition]);
  });

  test.each([
    [{ sortBy: "createdAt" }, [{ createdAt: "desc" }]],
    [{ sortBy: "createdAt", order: "asc" }, [{ createdAt: "asc" }]],
    [{ sortBy: "dueDate" }, [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }]],
    [
      { sortBy: "dueDate", order: "desc" },
      [{ dueDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    ],
    [{ sortBy: "priority" }, [{ priority: "desc" }, { createdAt: "desc" }]],
    [{ sortBy: "priority", order: "asc" }, [{ priority: "asc" }, { createdAt: "desc" }]],
  ])("sorts correctly for %o", async (query, expectedOrder) => {
    prismaMock.task.findMany.mockResolvedValue([]);

    await request(app).get("/api/tasks").query(query);

    expect(prismaMock.task.findMany.mock.calls[0][0].orderBy).toEqual(expectedOrder);
  });

  test.each([
    ["status=DONE", "status must be one of: PENDING, IN_PROGRESS, COMPLETED"],
    ["priority=HUGE", "priority must be one of: LOW, MEDIUM, HIGH, URGENT"],
    ["categoryId=abc", 'categoryId must be a valid ID or "none"'],
    ["view=yesterday", "view must be one of: today, upcoming, overdue, starred"],
    ["sortBy=title", "sortBy must be one of: createdAt, dueDate, priority"],
    ["order=up", "order must be asc or desc"],
    ["page=2", "Unknown query parameters: page"],
    ["status=PENDING&status=COMPLETED", "status must be provided only once"],
    [`search=${"a".repeat(201)}`, "search must be 200 characters or fewer"],
  ])("rejects ?%s", async (queryString, expectedError) => {
    const response = await request(app).get(`/api/tasks?${queryString}`);

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Invalid query parameters");
    expect(response.body.errors).toContain(expectedError);
    expect(prismaMock.task.findMany).not.toHaveBeenCalled();
  });

  test("accepts a search of exactly 200 characters", async () => {
    prismaMock.task.findMany.mockResolvedValue([]);

    const response = await request(app)
      .get("/api/tasks")
      .query({ search: "a".repeat(200) });

    expect(response.status).toBe(200);
  });

  test("hides internal details when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.task.findMany.mockRejectedValue(new Error("Cannot reach secret-host.example"));

    const response = await request(app).get("/api/tasks");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      message: "Something went wrong on the server",
    });
    expect(response.text).not.toContain("secret-host");
  });
});

// ------------------------------------------------------
// GET /api/tasks/:id
// ------------------------------------------------------

describe("GET /api/tasks/:id", () => {
  test("returns one task", async () => {
    prismaMock.task.findUnique.mockResolvedValue(makeTask({ title: "Buy milk" }));

    const response = await request(app).get(`/api/tasks/${TASK_ID}`);

    expect(response.status).toBe(200);
    expect(response.body.data.title).toBe("Buy milk");
    expect(prismaMock.task.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: TASK_ID, userId: USER_ID } })
    );
  });

  test("returns 404 when the task does not exist", async () => {
    prismaMock.task.findUnique.mockResolvedValue(null);

    const response = await request(app).get(`/api/tasks/${TASK_ID}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ success: false, message: "Task not found" });
  });
});

test.each(["get", "patch", "delete"])(
  "%s with an invalid task ID returns 400 without using the database",
  async (method) => {
    const response = await request(app)[method]("/api/tasks/not-an-id");

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ success: false, message: "Invalid task ID" });
  }
);

// ------------------------------------------------------
// POST /api/tasks
// ------------------------------------------------------

describe("POST /api/tasks", () => {
  test("creates a task with only a title and removes spaces around it", async () => {
    prismaMock.task.create.mockResolvedValue(makeTask({ title: "Buy milk" }));

    const response = await request(app).post("/api/tasks").send({ title: "  Buy milk  " });

    expect(response.status).toBe(201);
    expect(response.body.data.title).toBe("Buy milk");
    expect(prismaMock.task.create.mock.calls[0][0].data).toEqual({
      title: "Buy milk",
      userId: USER_ID,
    });
  });

  test("saves every allowed field", async () => {
    prismaMock.category.findUnique.mockResolvedValue({ id: CATEGORY_ID });
    prismaMock.task.create.mockResolvedValue(makeTask());

    const response = await request(app).post("/api/tasks").send({
      title: "Buy milk",
      description: "  Two bottles  ",
      status: "IN_PROGRESS",
      priority: "HIGH",
      isStarred: true,
      dueDate: "2026-12-26T17:00:00+05:30",
      categoryId: CATEGORY_ID,
    });

    expect(response.status).toBe(201);
    expect(prismaMock.task.create.mock.calls[0][0].data).toEqual({
      title: "Buy milk",
      description: "Two bottles",
      status: "IN_PROGRESS",
      priority: "HIGH",
      isStarred: true,
      dueDate: new Date("2026-12-26T11:30:00.000Z"),
      categoryId: CATEGORY_ID,
      userId: USER_ID,
    });
  });

  test("a task created as completed gets a completion time", async () => {
    prismaMock.task.create.mockResolvedValue(makeTask({ status: "COMPLETED", completedAt: NOW }));

    await request(app).post("/api/tasks").send({ title: "Done already", status: "COMPLETED" });

    expect(prismaMock.task.create.mock.calls[0][0].data.completedAt).toEqual(NOW);
  });

  test("an empty description is saved as null", async () => {
    prismaMock.task.create.mockResolvedValue(makeTask());

    await request(app).post("/api/tasks").send({ title: "Buy milk", description: "   " });

    expect(prismaMock.task.create.mock.calls[0][0].data.description).toBeNull();
  });

  test("accepts the longest allowed title and description", async () => {
    prismaMock.task.create.mockResolvedValue(makeTask());

    const response = await request(app)
      .post("/api/tasks")
      .send({ title: "a".repeat(200), description: "b".repeat(5000) });

    expect(response.status).toBe(201);
  });

  test.each([
    ["a missing title", {}, "title is required and cannot be empty"],
    ["a title with only spaces", { title: "   " }, "title is required and cannot be empty"],
    ["a long title", { title: "a".repeat(201) }, "title must be 200 characters or fewer"],
    [
      "a numeric description",
      { title: "A", description: 5 },
      "description must be a string or null",
    ],
    [
      "a long description",
      { title: "A", description: "a".repeat(5001) },
      "description must be 5000 characters or fewer",
    ],
    [
      "an unknown status",
      { title: "A", status: "DONE" },
      "status must be one of: PENDING, IN_PROGRESS, COMPLETED",
    ],
    [
      "an unknown priority",
      { title: "A", priority: "HUGE" },
      "priority must be one of: LOW, MEDIUM, HIGH, URGENT",
    ],
    ["a star that is text", { title: "A", isStarred: "yes" }, "isStarred must be true or false"],
    [
      "an invalid category",
      { title: "A", categoryId: "abc" },
      "categoryId must be a valid ID or null",
    ],
    ["a field set by the server", { title: "A", completedAt: null }, "Unknown fields: completedAt"],
    ["a list instead of an object", [], "Request body must be a JSON object"],
  ])("rejects %s", async (description, body, expectedError) => {
    const response = await request(app).post("/api/tasks").send(body);

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Validation failed");
    expect(response.body.errors).toContain(expectedError);
    expect(prismaMock.task.create).not.toHaveBeenCalled();
  });

  test("rejects a due date without a timezone", async () => {
    const response = await request(app)
      .post("/api/tasks")
      .send({ title: "A", dueDate: "2026-12-25T10:30:00" });

    expect(response.status).toBe(400);
    expect(response.body.errors[0]).toContain("dueDate must be an ISO date-time with timezone");
  });

  // The website only supports these years. The day counts as seen in India.
  test.each([
    ["the first supported moment", "2000-01-01T00:00:00+05:30"],
    ["the same moment, written in UTC", "1999-12-31T18:30:00.000Z"],
    ["the last supported minute", "2099-12-31T23:59:00+05:30"],
  ])("accepts %s as a due date", async (description, dueDate) => {
    prismaMock.task.create.mockResolvedValue(makeTask());

    const response = await request(app).post("/api/tasks").send({ title: "A", dueDate });

    expect(response.status).toBe(201);
    expect(prismaMock.task.create.mock.calls[0][0].data.dueDate).toEqual(new Date(dueDate));
  });

  test.each([
    ["year 50", "0050-01-01T10:30:00Z"],
    ["the last minute of 1999", "1999-12-31T23:59:00+05:30"],
    ["1 January 2100 in India", "2100-01-01T00:00:00+05:30"],
    ["the same moment, written in UTC", "2099-12-31T18:30:00.000Z"],
    ["year 9999", "9999-12-31T23:59:00Z"],
  ])("rejects %s as a due date", async (description, dueDate) => {
    const created = await request(app).post("/api/tasks").send({ title: "A", dueDate });
    const updated = await request(app).patch(`/api/tasks/${TASK_ID}`).send({ dueDate });

    for (const response of [created, updated]) {
      expect(response.status).toBe(400);
      expect(response.body.errors).toEqual([
        "dueDate must be between 2000-01-01 and 2099-12-31 (India time)",
      ]);
    }
  });

  test("rejects a due date that is not on the calendar", async () => {
    const response = await request(app)
      .post("/api/tasks")
      .send({ title: "A", dueDate: "2026-02-30T10:30:00+05:30" });

    expect(response.status).toBe(400);
    expect(response.body.errors[0]).toContain("dueDate must be an ISO date-time with timezone");
    expect(prismaMock.task.create).not.toHaveBeenCalled();
  });

  test("reports all problems at once", async () => {
    const response = await request(app)
      .post("/api/tasks")
      .send({ title: "", status: "DONE", isStarred: 1 });

    expect(response.body.errors).toHaveLength(3);
  });

  test("rejects a category that does not exist", async () => {
    prismaMock.category.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .post("/api/tasks")
      .send({ title: "Buy milk", categoryId: CATEGORY_ID });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Category not found");
    expect(prismaMock.task.create).not.toHaveBeenCalled();
  });

  test("handles a category that disappears just before saving", async () => {
    prismaMock.category.findUnique.mockResolvedValue({ id: CATEGORY_ID });
    prismaMock.task.create.mockRejectedValue(makePrismaError("P2003"));

    const response = await request(app)
      .post("/api/tasks")
      .send({ title: "Buy milk", categoryId: CATEGORY_ID });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("A related record does not exist");
  });
});

// ------------------------------------------------------
// PATCH /api/tasks/:id
// ------------------------------------------------------

describe("PATCH /api/tasks/:id", () => {
  test("changes only the fields that were sent", async () => {
    prismaMock.task.findUnique.mockResolvedValue(makeTask());
    prismaMock.task.update.mockResolvedValue(makeTask({ title: "New title" }));

    const response = await request(app).patch(`/api/tasks/${TASK_ID}`).send({ title: "New title" });

    expect(response.status).toBe(200);
    expect(response.body.data.title).toBe("New title");
    expect(prismaMock.task.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: TASK_ID, userId: USER_ID },
        data: { title: "New title" },
      })
    );
  });

  test("completing a task stores the completion time", async () => {
    prismaMock.task.findUnique.mockResolvedValue(makeTask({ status: "PENDING" }));
    prismaMock.task.update.mockResolvedValue(makeTask({ status: "COMPLETED", completedAt: NOW }));

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .send({ status: "COMPLETED" });

    expect(prismaMock.task.update.mock.calls[0][0].data).toEqual({
      status: "COMPLETED",
      completedAt: NOW,
    });
    expect(response.body.data.completedAt).toBe(NOW.toISOString());
  });

  test("reopening a task removes the completion time", async () => {
    prismaMock.task.findUnique.mockResolvedValue(
      makeTask({ status: "COMPLETED", completedAt: NOW })
    );
    prismaMock.task.update.mockResolvedValue(makeTask());

    await request(app).patch(`/api/tasks/${TASK_ID}`).send({ status: "PENDING" });

    expect(prismaMock.task.update.mock.calls[0][0].data).toEqual({
      status: "PENDING",
      completedAt: null,
    });
  });

  // Another request can change the task between reading and saving it. So the status and
  // the completion time are always saved together, even when the status looks unchanged.
  const EARLIER = new Date("2026-12-20T06:00:00.000Z");

  test.each([
    ["completing it again keeps the first time", "COMPLETED", EARLIER, "COMPLETED", EARLIER],
    ["completing it again adds a missing time", "COMPLETED", null, "COMPLETED", NOW],
    ["an old leftover time is not reused", "PENDING", EARLIER, "COMPLETED", NOW],
    ["an open task never has a time", "PENDING", null, "IN_PROGRESS", null],
  ])("%s", async (description, oldStatus, oldTime, newStatus, expectedTime) => {
    prismaMock.task.findUnique.mockResolvedValue(
      makeTask({ status: oldStatus, completedAt: oldTime })
    );
    prismaMock.task.update.mockResolvedValue(makeTask({ status: newStatus }));

    await request(app).patch(`/api/tasks/${TASK_ID}`).send({ status: newStatus });

    expect(prismaMock.task.update.mock.calls[0][0].data).toEqual({
      status: newStatus,
      completedAt: expectedTime,
    });
  });

  test("null removes the description, due date and category", async () => {
    prismaMock.task.findUnique.mockResolvedValue(makeTask());
    prismaMock.task.update.mockResolvedValue(makeTask());

    const changes = { description: null, dueDate: null, categoryId: null };
    const response = await request(app).patch(`/api/tasks/${TASK_ID}`).send(changes);

    expect(response.status).toBe(200);
    expect(prismaMock.task.update.mock.calls[0][0].data).toEqual(changes);
  });

  test("rejects an empty update", async () => {
    const response = await request(app).patch(`/api/tasks/${TASK_ID}`).send({});

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(["Provide at least one field to update"]);
  });

  test("returns 404 when the task does not exist", async () => {
    prismaMock.task.findUnique.mockResolvedValue(null);

    const response = await request(app).patch(`/api/tasks/${TASK_ID}`).send({ title: "New" });

    expect(response.status).toBe(404);
    expect(prismaMock.task.update).not.toHaveBeenCalled();
  });

  test("rejects a category that does not exist", async () => {
    prismaMock.task.findUnique.mockResolvedValue(makeTask());
    prismaMock.category.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .send({ categoryId: CATEGORY_ID });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Category not found");
    expect(prismaMock.task.update).not.toHaveBeenCalled();
  });

  test("returns 404 when the task is deleted just before saving", async () => {
    prismaMock.task.findUnique.mockResolvedValue(makeTask());
    prismaMock.task.update.mockRejectedValue(makePrismaError("P2025"));

    const response = await request(app).patch(`/api/tasks/${TASK_ID}`).send({ title: "New" });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Record not found");
  });
});

// ------------------------------------------------------
// DELETE /api/tasks/:id
// ------------------------------------------------------

describe("DELETE /api/tasks/:id", () => {
  test("deletes the task", async () => {
    prismaMock.task.findUnique.mockResolvedValue({ id: TASK_ID });
    prismaMock.task.delete.mockResolvedValue(makeTask());

    const response = await request(app).delete(`/api/tasks/${TASK_ID}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: "Task deleted",
      data: { id: TASK_ID },
    });
    expect(prismaMock.task.delete).toHaveBeenCalledWith({
      where: { id: TASK_ID, userId: USER_ID },
    });
  });

  test("returns 404 when the task does not exist", async () => {
    prismaMock.task.findUnique.mockResolvedValue(null);

    const response = await request(app).delete(`/api/tasks/${TASK_ID}`);

    expect(response.status).toBe(404);
    expect(prismaMock.task.delete).not.toHaveBeenCalled();
  });
});
