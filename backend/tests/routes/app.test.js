import { afterEach, describe, expect, test, vi } from "vitest";
import request from "../helpers/request.js";
import app from "../../src/app.js";
import { prismaMock } from "../helpers/prismaMock.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/health", () => {
  test("reports a working database", async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ "?column?": 1 }]);

    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ success: true, status: "ok", database: "connected" });
  });

  test("returns 503 without internal details when the database is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.$queryRaw.mockRejectedValue(new Error("secret-host refused"));

    const response = await request(app).get("/api/health");

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ success: false, database: "disconnected" });
    expect(response.text).not.toContain("secret-host");
  });
});

describe("general behaviour of the API", () => {
  test("returns 404 for an unknown address", async () => {
    const response = await request(app).get("/api/unknown");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ success: false, message: "Route not found" });
  });

  test("returns 400 for a body that is not valid JSON", async () => {
    const response = await request(app)
      .post("/api/tasks")
      .set("Content-Type", "application/json")
      .send('{"title": ');

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Request body contains invalid JSON");
  });

  test("returns 413 for a body larger than 100kb", async () => {
    const response = await request(app)
      .post("/api/tasks")
      .send({ title: "a".repeat(101 * 1024) });

    expect(response.status).toBe(413);
    expect(response.body.message).toBe("Request body is too large");
  });

  test("allows only the frontend's address and does not reveal Express", async () => {
    const response = await request(app)
      .get("/api/unknown")
      .set("Origin", "https://another-site.example");

    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(response.headers).not.toHaveProperty("x-powered-by");
  });
});
