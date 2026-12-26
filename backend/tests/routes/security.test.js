// How the API protects itself against wrong or harmful requests.
import { afterEach, describe, expect, test, vi } from "vitest";
import request from "../helpers/request.js";
import app, { createApp } from "../../src/app.js";
import { prismaMock } from "../helpers/prismaMock.js";
import { CATEGORY_ID, SUBTASK_ID, TASK_ID } from "../helpers/testData.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("security headers", () => {
  test.each([
    ["a normal answer", "/api/tasks", 200],
    ["an error", "/api/unknown", 404],
  ])("are part of %s", async (description, path, status) => {
    prismaMock.task.findMany.mockResolvedValue([]);

    const response = await request(app).get(path);

    expect(response.status).toBe(status);
    expect(response.headers).toMatchObject({
      "content-security-policy": "default-src 'none';frame-ancestors 'none'",
      "strict-transport-security": "max-age=31536000; includeSubDomains",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    expect(response.headers).not.toHaveProperty("x-powered-by");
    expect(response.headers).not.toHaveProperty("server");
  });
});

describe("CORS", () => {
  const website = "https://tasks.example.com";
  const otherWebsite = "https://www.example.com";
  const unknownWebsite = "https://unknown.example";

  // Asks like a browser does before it sends a change from another website.
  async function askPermission(allowedOrigins, origin) {
    const response = await request(createApp({ allowedOrigins }))
      .options("/api/tasks")
      .set("Origin", origin)
      .set("Access-Control-Request-Method", "PATCH");
    return response.headers["access-control-allow-origin"];
  }

  test("allows every address in the list, and no other", async () => {
    const allowedOrigins = [website, otherWebsite];

    expect(await askPermission(allowedOrigins, website)).toBe(website);
    expect(await askPermission(allowedOrigins, otherWebsite)).toBe(otherWebsite);
    expect(await askPermission(allowedOrigins, unknownWebsite)).toBeUndefined();
  });

  test("a single address is the only one that is ever named", async () => {
    expect(await askPermission([website], website)).toBe(website);
    expect(await askPermission([website], unknownWebsite)).toBe(website);
  });

  test("an empty list allows no other website, not even localhost", async () => {
    expect(await askPermission([], unknownWebsite)).toBeUndefined();
    expect(await askPermission([], "http://localhost:5173")).toBeUndefined();
  });

  test("the local frontend works during development", async () => {
    const response = await request(app)
      .options("/api/tasks")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(response.headers["access-control-allow-methods"]).toContain("POST");
    expect(response.headers["access-control-allow-headers"]).toBe("content-type");
  });
});

describe("requests that can't be read", () => {
  test.each([
    ["get", "/api/tasks/%E0%A4%A"],
    ["patch", "/api/categories/%"],
    ["delete", "/api/subtasks/%ZZ"],
  ])("%s %s returns 400 instead of a server error", async (method, path) => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await request(app)[method](path);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ success: false, message: "Request address is not valid" });
    expect(console.error).not.toHaveBeenCalled();
  });

  test("an unknown text encoding returns 415 without repeating the request", async () => {
    const response = await request(app)
      .post("/api/tasks")
      .set("Content-Type", "application/json; charset=secret-charset")
      .send('{"title":"A"}');

    expect(response.status).toBe(415);
    expect(response.body).toEqual({ success: false, message: "Request could not be read" });
  });

  test("a body that is not sent as JSON is not accepted", async () => {
    const response = await request(app)
      .post("/api/tasks")
      .set("Content-Type", "text/plain")
      .send('{"title":"A"}');

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(["Request body must be a JSON object"]);
  });

  test("a body that is too large is refused for changes as well", async () => {
    const response = await request(app)
      .patch(`/api/tasks/${TASK_ID}`)
      .send({ description: "a".repeat(101 * 1024) });

    expect(response.status).toBe(413);
    expect(response.body).toEqual({ success: false, message: "Request body is too large" });
  });
});

describe("null characters", () => {
  // The fake database fails the test if one of these requests reaches it.
  test.each([
    ["post", "/api/tasks", "title"],
    ["patch", `/api/tasks/${TASK_ID}`, "title"],
    ["patch", `/api/tasks/${TASK_ID}`, "description"],
    ["post", "/api/categories", "name"],
    ["patch", `/api/categories/${CATEGORY_ID}`, "name"],
    ["post", `/api/tasks/${TASK_ID}/subtasks`, "title"],
    ["patch", `/api/subtasks/${SUBTASK_ID}`, "title"],
  ])("%s %s rejects them in %s", async (method, path, field) => {
    const client = request(app);
    const response = await client[method](path).send({ [field]: "Buy\0milk" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      success: false,
      message: "Validation failed",
      errors: [`${field} must not contain null characters`],
    });
  });

  test("are rejected in a search", async () => {
    const response = await request(app).get("/api/tasks?search=milk%00");

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(["search must not contain null characters"]);
  });

  test("are rejected in an ID", async () => {
    const response = await request(app).get(`/api/tasks/${TASK_ID}%00`);

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Invalid task ID");
  });
});

test("a database timeout does not reveal details", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  prismaMock.task.findMany.mockRejectedValue(new Error("timeout: secret-host"));

  const response = await request(app).get("/api/tasks");

  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    success: false,
    message: "Something went wrong on the server",
  });
});
