import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as api from "../../src/api/api.js";
import {
  apiError,
  failToConnect,
  mockApi,
  neverAnswer,
  setOnline,
  strangeAnswer,
  tooManyRequests,
} from "../helpers/mockApi.js";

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
    [
      "updateSubtask",
      ["s1", { isCompleted: true }],
      "PATCH",
      "/subtasks/s1",
      { isCompleted: true },
    ],
  ])("%s(%j)", async (functionName, args, method, path, body) => {
    // Lists arrive as an array, single records as an object.
    const isList = functionName === "fetchTasks" || functionName === "fetchCategories";
    const answer = isList ? [{ id: "answer" }] : { id: "answer" };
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

describe("the login", () => {
  const user = { id: "user-1", name: "Asha", email: "asha@gmail.com" };

  function getHeaders() {
    return window.fetch.mock.lastCall[1].headers;
  }

  test("every request sends the cookie, and names the user after signing in", async () => {
    mockApi({ "GET /tasks": [] });

    await api.fetchTasks("");
    expect(window.fetch.mock.lastCall[1].credentials).toBe("include");
    expect(getHeaders()).toEqual({ "X-TaskFlow-Request": "1" });

    api.setSession(user);
    await api.fetchTasks("");
    expect(getHeaders()).toEqual({ "X-TaskFlow-Request": "1", "X-TaskFlow-User": "user-1" });

    api.setSession(null);
    await api.fetchTasks("");
    expect(getHeaders()).not.toHaveProperty("X-TaskFlow-User");
  });

  test("only a 401 answer of our own backend ends the session", async () => {
    const onSignedOut = vi.fn();
    api.setSession(user, onSignedOut);

    // For example the login page that Vercel shows in front of a preview.
    mockApi({ "GET /tasks": () => strangeAnswer(401) });
    await expect(api.fetchTasks("")).rejects.toMatchObject({ isSignedOut: false });
    mockApi({ "GET /tasks": () => apiError(403, "Not allowed") });
    await expect(api.fetchTasks("")).rejects.toMatchObject({ isSignedOut: false });
    expect(onSignedOut).not.toHaveBeenCalled();

    mockApi({ "GET /tasks": () => apiError(401, "Please sign in") });
    await expect(api.fetchTasks("")).rejects.toThrow("Your session has ended. Sign in again");
    expect(onSignedOut).toHaveBeenCalledOnce();
  });

  test("a late answer to an earlier login doesn't end the new one", async () => {
    const answer = Promise.withResolvers();
    const onSignedOut = vi.fn();
    mockApi({ "GET /tasks": () => answer.promise });

    api.setSession(user, onSignedOut);
    const oldRequest = api.fetchTasks("");
    api.setSession(user, onSignedOut);
    answer.resolve(apiError(401, "Please sign in"));

    await expect(oldRequest).rejects.toMatchObject({ isSignedOut: true });
    expect(onSignedOut).not.toHaveBeenCalled();
  });

  test("the current user is null without a login, but other problems are errors", async () => {
    mockApi({ "GET /auth/me": user });
    await expect(api.fetchCurrentUser()).resolves.toEqual(user);

    mockApi({ "GET /auth/me": () => apiError(401, "Please sign in") });
    await expect(api.fetchCurrentUser()).resolves.toBeNull();

    mockApi({ "GET /auth/me": failToConnect });
    await expect(api.fetchCurrentUser()).rejects.toThrow("Can't reach the server");
  });
});

test.each([
  ["a custom address", "https://api.example.com/api", true, "https://api.example.com/api"],
  ["the local backend during development", undefined, true, "http://localhost:5000/api"],
  ["its own address when published, never localhost", undefined, false, "/api"],
])("uses %s", (description, customUrl, isDevelopment, expected) => {
  expect(api.getApiBaseUrl(customUrl, isDevelopment)).toBe(expected);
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

describe("too many requests (429)", () => {
  const NOW = new Date("2026-12-25T06:30:00Z");

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    ["JSON", '{"success":false,"message":"Firewall details","errors":["Blocked"]}'],
    ["HTML", "<!doctype html><h1>429</h1>"],
    ["plain text", "Too Many Requests"],
    ["nothing", ""],
  ])("shows our own message when the firewall sends %s", async (description, bodyText) => {
    mockApi({ "GET /tasks": tooManyRequests("30", bodyText) });

    await expect(api.fetchTasks("")).rejects.toMatchObject({
      name: "ApiError",
      status: 429,
      message: "Too many requests in a short time. Please wait 30 seconds, then try again.",
      details: [],
    });
  });

  test.each([
    ["seconds", "1", "1 second,"],
    ["a longer time", "120", "2 minutes,"],
    ["a date", "Fri, 25 Dec 2026 06:30:45 GMT", "45 seconds,"],
    ["a date in the past", "Fri, 25 Dec 2026 06:00:00 GMT", "1 second,"],
    ["an extreme time", "999999", "10 minutes,"],
    ["something unreadable", "soon", "60 seconds,"],
    ["no header", undefined, "60 seconds,"],
  ])("Retry-After with %s", async (description, retryAfter, expected) => {
    mockApi({ "GET /tasks": tooManyRequests(retryAfter) });

    await expect(api.fetchTasks("")).rejects.toThrow(`Please wait ${expected}`);
  });

  test("sends nothing while waiting, and works again afterwards", async () => {
    mockApi({
      "GET /tasks": tooManyRequests("30"),
      "POST /tasks": { id: "new-task" },
    });
    await expect(api.fetchTasks("")).rejects.toMatchObject({ status: 429 });

    vi.setSystemTime(NOW.getTime() + 20 * 1000);
    await expect(api.createTask({ title: "A" })).rejects.toThrow("Please wait 10 seconds");
    expect(window.fetch).toHaveBeenCalledOnce();

    vi.setSystemTime(NOW.getTime() + 30 * 1000);
    // Nothing is sent again by itself. This is a new call.
    expect(window.fetch).toHaveBeenCalledOnce();
    await expect(api.createTask({ title: "A" })).resolves.toEqual({ id: "new-task" });
    expect(window.fetch).toHaveBeenCalledTimes(2);
  });

  test("the longest waiting time counts when two requests are refused", async () => {
    mockApi({ "GET /tasks": tooManyRequests("50"), "GET /categories": tooManyRequests("5") });

    const results = await Promise.allSettled([api.fetchTasks(""), api.fetchCategories()]);

    expect(results.map((result) => result.reason.status)).toEqual([429, 429]);
    expect(window.fetch).toHaveBeenCalledTimes(2);
    await expect(api.fetchTasks("")).rejects.toThrow("Please wait 50 seconds");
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
      message: "Can't reach the server. Check your connection and try again.",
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

describe("did our backend really refuse the change?", () => {
  function saveTitle() {
    return api.updateTask("t1", { title: "A" });
  }

  test.each([
    [400, "Validation failed"],
    [404, "Task not found"],
    [409, "Name already exists"],
    [413, "Request body is too large"],
  ])("yes: %i in the format of our backend", async (status, message) => {
    mockApi({ "PATCH /tasks/t1": () => apiError(status, message) });

    await expect(saveTitle()).rejects.toMatchObject({ status, message, isRefused: true });
  });

  test.each([
    ["no connection", failToConnect],
    ["401 from our backend", () => apiError(401, "Token expired")],
    ["403 from our backend", () => apiError(403, "Not your task")],
    ["408", () => apiError(408, "Request timeout")],
    ["429", () => tooManyRequests("30")],
    ["500", () => apiError(500, "Something went wrong on the server")],
    ["503", () => apiError(503, "Unavailable")],
    ["200 with success: false", () => apiError(200, "Something is wrong")],
    ["200 with HTML", () => strangeAnswer(200)],
    ["200 with broken JSON", () => strangeAnswer(200, '{"success":true,"data":{"id":')],
    ["200 with nothing", () => strangeAnswer(200, "")],
    ["200 without data", () => strangeAnswer(200, '{"success":true}')],
    ["200 with data that is no task", () => strangeAnswer(200, '{"success":true,"data":"ok"}')],
    ["200 with a list instead of a task", () => strangeAnswer(200, '{"success":true,"data":[]}')],
    ["200 with foreign JSON", () => strangeAnswer(200, '{"hello":"world"}')],
    ["400 with HTML", () => strangeAnswer(400)],
    ["403 with HTML", () => strangeAnswer(403)],
    ["404 with HTML", () => strangeAnswer(404)],
    ["404 with foreign JSON", () => strangeAnswer(404, '{"message":"NOT_FOUND host-1"}')],
    ["502 with HTML", () => strangeAnswer(502)],
  ])("no: %s", async (description, answer) => {
    mockApi({ "PATCH /tasks/t1": answer });

    const error = await saveTitle().catch((saveError) => saveError);

    expect(error).toMatchObject({ name: "ApiError", isRefused: false });
    // Never show text that did not come from our backend, and never send it again by itself.
    expect(error.message).not.toMatch(/<|Secret|Unexpected|host-1|Token/);
    expect(window.fetch).toHaveBeenCalledOnce();
  });

  test("not signed in and not allowed have different explanations", async () => {
    mockApi({
      "PATCH /tasks/t1": () => strangeAnswer(401),
      "GET /tasks": () => strangeAnswer(403),
    });

    await expect(saveTitle()).rejects.toThrow("Sign in again");
    await expect(api.fetchTasks("")).rejects.toThrow("You don't have permission");
  });

  test.each([
    ["200 with HTML", () => strangeAnswer(200), true],
    ["201 without data", () => strangeAnswer(201, '{"success":true}'), true],
    ["504", () => strangeAnswer(504), true],
    ["400", () => apiError(400, "Validation failed"), false],
    ["403", () => strangeAnswer(403), false],
    ["500", () => apiError(500, "Something went wrong on the server"), true],
    ["502", () => strangeAnswer(502), true],
    ["503", () => apiError(503, "Unavailable"), true],
    ["a failed connection", failToConnect, true],
  ])("a change may have been saved after %s", async (description, answer, isUncertain) => {
    mockApi({ "POST /tasks": answer });

    const error = await api.createTask({ title: "A" }).catch((createError) => createError);

    expect(error.isUncertain).toBe(isUncertain);
    expect(error.message.includes("may still have been saved")).toBe(isUncertain);
    expect(window.fetch).toHaveBeenCalledOnce();
  });

  test.each([
    ["PATCH /tasks/t1", () => api.updateTask("t1", { title: "A" })],
    ["DELETE /tasks/t1", () => api.deleteTask("t1")],
    ["POST /tasks/t1/subtasks", () => api.createSubtask("t1", "Step")],
    ["POST /categories", () => api.createCategory({ name: "Work" })],
  ])("the same is true for %s, and nothing is sent twice", async (name, sendRequest) => {
    for (const answer of [failToConnect, () => apiError(500, "Problem")]) {
      window.fetch.mockClear();
      mockApi({ [name]: answer });

      const error = await sendRequest().catch((requestError) => requestError);

      expect(error).toMatchObject({ isUncertain: true, isRefused: false });
      expect(error.message).toContain("may still have been saved");
      expect(window.fetch).toHaveBeenCalledOnce();
    }
  });

  test.each([
    ["POST", () => api.createTask({ title: "A" })],
    ["PATCH", () => api.updateTask("t1", { title: "A" })],
    ["DELETE", () => api.deleteTask("t1")],
  ])("without a network, a %s is never sent, so it surely saved nothing", async (name, send) => {
    setOnline(false);

    await expect(send()).rejects.toMatchObject({
      status: 0,
      isUncertain: false,
      message: "Can't reach the server. Check your connection and try again.",
    });
    expect(window.fetch).not.toHaveBeenCalled();
  });

  test("losing the network after sending is uncertain", async () => {
    mockApi({
      "POST /tasks": () => {
        setOnline(false);
        return failToConnect();
      },
    });

    await expect(api.createTask({ title: "A" })).rejects.toMatchObject({ isUncertain: true });
  });

  test("loading is still tried without a network", async () => {
    setOnline(false);
    mockApi({ "GET /tasks": [] });

    await expect(api.fetchTasks("")).resolves.toEqual([]);
  });

  test.each([
    ["a failed connection", failToConnect, false, "Can't reach the server. Check your connection"],
    ["500", () => apiError(500, "Something went wrong"), false, "Something went wrong"],
    ["502", () => strangeAnswer(502), false, "Request failed (502)"],
    ["504", () => strangeAnswer(504), true, "Request failed (504)"],
  ])("loading never talks about saving (%s)", async (name, answer, isUncertain, message) => {
    mockApi({ "GET /tasks": answer });

    const error = await api.fetchTasks("").catch((loadError) => loadError);

    expect(error.isUncertain).toBe(isUncertain);
    expect(error.message).toContain(message);
    expect(error.message).not.toContain("saved");
  });

  test.each([
    ["POST /auth/google", () => api.signIn("token")],
    ["POST /auth/logout", () => api.signOut()],
  ])("%s never talks about saving either", async (name, sendRequest) => {
    mockApi({ [name]: failToConnect });
    await expect(sendRequest()).rejects.toThrow("Check your connection and try again.");

    mockApi({ [name]: () => apiError(503, "Please try again later.") });
    await expect(sendRequest()).rejects.toMatchObject({ message: "Please try again later." });

    mockApi({ [name]: () => strangeAnswer(504) });
    await expect(sendRequest()).rejects.toMatchObject({ message: "Request failed (504)" });
  });

  test("a connection that breaks during the answer may still have saved the change", async () => {
    window.fetch.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => {
        throw new TypeError("network error");
      },
    });

    const error = await api.createTask({ title: "A" }).catch((createError) => createError);

    expect(error).toMatchObject({ status: 0, isRefused: false, isUncertain: true });
    expect(error.message).toContain("may still have been saved");
    expect(window.fetch).toHaveBeenCalledOnce();
  });

  test("a list that is not a list is not accepted", async () => {
    mockApi({ "GET /tasks": { id: "x" }, "GET /categories": "x" });

    await expect(api.fetchTasks("")).rejects.toMatchObject({ name: "ApiError" });
    await expect(api.fetchCategories()).rejects.toMatchObject({ name: "ApiError" });
  });
});
