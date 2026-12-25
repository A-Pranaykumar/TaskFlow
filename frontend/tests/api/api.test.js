import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as api from "../../src/api/api.js";
import { apiError, failToConnect, mockApi, neverAnswer } from "../helpers/mockApi.js";

const BASE_URL = "http://taskflow-test.invalid/api";

describe("every function sends the right request and returns the data", () => {
  test.each([
    ["fetchTasks", [""], "GET", "/tasks"],
    ["fetchTasks", ["view=today"], "GET", "/tasks?view=today"],
    ["fetchCategories", [], "GET", "/categories"],
    ["fetchDashboardStats", [], "GET", "/dashboard/stats"],
    ["createTask", [{ title: "A" }], "POST", "/tasks", { title: "A" }],
    ["updateTask", ["t1", { title: "B" }], "PATCH", "/tasks/t1", { title: "B" }],
    ["createCategory", [{ name: "Work" }], "POST", "/categories", { name: "Work" }],
    ["updateCategory", ["c1", { name: "Home" }], "PATCH", "/categories/c1", { name: "Home" }],
    ["createSubtask", ["t1", "Step"], "POST", "/tasks/t1/subtasks", { title: "Step" }],
    ["updateSubtask", ["s1", { isCompleted: true }], "PATCH", "/subtasks/s1", { isCompleted: true }],
  ])("%s(%j)", async (functionName, args, method, path, body) => {
    const answer = { id: "answer" };
    mockApi({ [`${method} ${path}`]: answer });

    const result = await api[functionName](...args);

    expect(result).toEqual(answer);
    const [url, options] = window.fetch.mock.calls[0];
    expect(url).toBe(BASE_URL + path);
    expect(options.method).toBe(method);

    if (body) {
      expect(JSON.parse(options.body)).toEqual(body);
      expect(options.headers["Content-Type"]).toBe("application/json");
    } else {
      expect(options.body).toBeUndefined();
    }
  });

  test.each([
    ["deleteTask", "/tasks/x1"],
    ["deleteCategory", "/categories/x1"],
    ["deleteSubtask", "/subtasks/x1"],
  ])("%s", async (functionName, path) => {
    mockApi({ [`DELETE ${path}`]: { id: "x1" } });

    await api[functionName]("x1");

    expect(window.fetch).toHaveBeenCalledExactlyOnceWith(
      BASE_URL + path,
      expect.objectContaining({ method: "DELETE" })
    );
  });
});

describe("requests that take too long", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    ["GET /tasks", () => api.fetchTasks(""), "Please try again."],
    ["POST /tasks", () => api.createTask({ title: "A" }), "may still have been saved"],
  ])("%s stops after 15 seconds and is not repeated", async (name, sendRequest, message) => {
    mockApi({ [name]: neverAnswer });
    let error = null;
    sendRequest().catch((requestError) => {
      error = requestError;
    });

    await vi.advanceTimersByTimeAsync(14999);
    expect(error).toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    expect(error).toMatchObject({ name: "ApiError", status: 0, isTimeout: true });
    expect(error.message).toContain(message);
    expect(window.fetch).toHaveBeenCalledOnce();
  });

  test("a normal answer leaves no timer behind", async () => {
    mockApi({ "GET /tasks": [] });

    await api.fetchTasks("");

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("errors", () => {
  test("a connection that breaks during the answer counts as a connection problem", async () => {
    window.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new TypeError("network error");
      },
    });

    await expect(api.fetchTasks("")).rejects.toMatchObject({ status: 0, isTimeout: false });
  });

  test("explains that the server can't be reached", async () => {
    mockApi({ "GET /tasks": failToConnect });

    await expect(api.fetchTasks("")).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
      message: "Can't reach the server. Check that the backend is running.",
    });
  });

  test("shows the first validation error and keeps all of them", async () => {
    const errors = ["title is required", "status is wrong"];
    mockApi({ "POST /tasks": () => apiError(400, "Validation failed", errors) });

    await expect(api.createTask({})).rejects.toMatchObject({
      status: 400,
      message: "title is required",
      details: errors,
    });
  });

  test("shows the server's message when there is no list of errors", async () => {
    mockApi({ "DELETE /tasks/t1": () => apiError(404, "Task not found") });

    await expect(api.deleteTask("t1")).rejects.toMatchObject({
      status: 404,
      message: "Task not found",
      details: [],
    });
  });

  test("treats success: false as an error, even with status 200", async () => {
    mockApi({ "GET /tasks": () => apiError(200, "Something is wrong") });

    await expect(api.fetchTasks("")).rejects.toThrow("Something is wrong");
  });

  test.each([200, 502])("handles an answer that is not JSON (status %i)", async (status) => {
    window.fetch.mockResolvedValue({
      ok: status === 200,
      status,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    });

    await expect(api.fetchTasks("")).rejects.toMatchObject({
      status,
      message: `Request failed (${status})`,
    });
  });
});
