import { afterEach, describe, expect, test, vi } from "vitest";
import request from "../helpers/request.js";
import app from "../../src/app.js";
import { prismaMock } from "../helpers/prismaMock.js";
import { SUBTASK_ID, TASK_ID, USER_ID, makeSubtask } from "../helpers/testData.js";

const LIST_URL = `/api/tasks/${TASK_ID}/subtasks`;
const SUBTASK_URL = `/api/subtasks/${SUBTASK_ID}`;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/tasks/:taskId/subtasks", () => {
  test("returns the subtasks of one task, oldest first", async () => {
    prismaMock.task.findUnique.mockResolvedValue({ id: TASK_ID });
    prismaMock.subtask.findMany.mockResolvedValue([makeSubtask({ title: "Step one" })]);

    const response = await request(app).get(LIST_URL);

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(1);
    expect(response.body.data[0].title).toBe("Step one");
    expect(prismaMock.subtask.findMany).toHaveBeenCalledWith({
      where: { taskId: TASK_ID },
      orderBy: { createdAt: "asc" },
    });
  });

  test("returns an empty list for a task without subtasks", async () => {
    prismaMock.task.findUnique.mockResolvedValue({ id: TASK_ID });
    prismaMock.subtask.findMany.mockResolvedValue([]);

    const response = await request(app).get(LIST_URL);

    expect(response.body).toEqual({ success: true, count: 0, data: [] });
  });
});

describe("POST /api/tasks/:taskId/subtasks", () => {
  test("creates a subtask that belongs to the task in the URL", async () => {
    prismaMock.task.findUnique.mockResolvedValue({ id: TASK_ID });
    prismaMock.subtask.create.mockResolvedValue(makeSubtask({ title: "Step one" }));

    const response = await request(app).post(LIST_URL).send({ title: " Step one " });

    expect(response.status).toBe(201);
    expect(response.body.data.title).toBe("Step one");
    expect(prismaMock.subtask.create).toHaveBeenCalledWith({
      data: { title: "Step one", taskId: TASK_ID },
    });
  });

  test.each([
    ["a missing title", {}, "title is required and cannot be empty"],
    ["a title with only spaces", { title: " " }, "title is required and cannot be empty"],
    ["a long title", { title: "a".repeat(201) }, "title must be 200 characters or fewer"],
    [
      "text instead of true or false",
      { title: "A", isCompleted: "no" },
      "isCompleted must be true or false",
    ],
    ["another task's ID in the body", { title: "A", taskId: TASK_ID }, "Unknown fields: taskId"],
    ["a list instead of an object", [], "Request body must be a JSON object"],
  ])("rejects %s", async (description, body, expectedError) => {
    const response = await request(app).post(LIST_URL).send(body);

    expect(response.status).toBe(400);
    expect(response.body.errors).toContain(expectedError);
  });
});

describe("problems with the parent task", () => {
  test.each(["get", "post"])("%s with an invalid task ID returns 400", async (method) => {
    const response = await request(app)[method]("/api/tasks/not-an-id/subtasks");

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Invalid task ID");
  });

  test("listing subtasks of a missing task returns 404", async () => {
    prismaMock.task.findUnique.mockResolvedValue(null);

    const response = await request(app).get(LIST_URL);

    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Task not found");
  });

  test("adding a subtask to a missing task returns 404", async () => {
    prismaMock.task.findUnique.mockResolvedValue(null);

    const response = await request(app).post(LIST_URL).send({ title: "Step one" });

    expect(response.status).toBe(404);
    expect(prismaMock.subtask.create).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/subtasks/:id", () => {
  test.each([
    ["ticks", { isCompleted: true }],
    ["unticks", { isCompleted: false }],
    ["renames", { title: "Better name" }],
  ])("%s a subtask", async (description, changes) => {
    prismaMock.subtask.findUnique.mockResolvedValue(makeSubtask());
    prismaMock.subtask.update.mockResolvedValue(makeSubtask(changes));

    const response = await request(app).patch(SUBTASK_URL).send(changes);

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject(changes);
    expect(prismaMock.subtask.update).toHaveBeenCalledWith({
      where: { id: SUBTASK_ID, task: { userId: USER_ID } },
      data: changes,
    });
  });

  test("rejects an empty update", async () => {
    const response = await request(app).patch(SUBTASK_URL).send({});

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(["Provide at least one field to update"]);
  });

  test("hides internal details when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.subtask.findUnique.mockRejectedValue(new Error("secret-host refused"));

    const response = await request(app).patch(SUBTASK_URL).send({ isCompleted: true });

    expect(response.status).toBe(500);
    expect(response.text).not.toContain("secret-host");
  });
});

describe("DELETE /api/subtasks/:id", () => {
  test("deletes the subtask", async () => {
    prismaMock.subtask.findUnique.mockResolvedValue({ id: SUBTASK_ID });
    prismaMock.subtask.delete.mockResolvedValue(makeSubtask());

    const response = await request(app).delete(SUBTASK_URL);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ id: SUBTASK_ID });
    expect(prismaMock.subtask.delete).toHaveBeenCalledWith({
      where: { id: SUBTASK_ID, task: { userId: USER_ID } },
    });
  });
});

describe("invalid and missing subtasks", () => {
  test.each(["patch", "delete"])("%s with an invalid ID returns 400", async (method) => {
    const response = await request(app)[method]("/api/subtasks/not-an-id").send({ title: "A" });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Invalid subtask ID");
  });

  test.each(["patch", "delete"])("%s returns 404 for a missing subtask", async (method) => {
    prismaMock.subtask.findUnique.mockResolvedValue(null);

    const response = await request(app)[method](SUBTASK_URL).send({ title: "A" });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Subtask not found");
  });
});
