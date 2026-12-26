import { afterEach, describe, expect, test, vi } from "vitest";
import request from "../helpers/request.js";
import app from "../../src/app.js";
import { prismaMock } from "../helpers/prismaMock.js";
import { CATEGORY_ID, USER_ID, makeCategory, makePrismaError } from "../helpers/testData.js";

const DUPLICATE_MESSAGE = "A category with this name already exists";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/categories", () => {
  test("returns categories by name with a simple task count", async () => {
    prismaMock.category.findMany.mockResolvedValue([makeCategory({ taskCount: 3 })]);

    const response = await request(app).get("/api/categories");

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(1);
    expect(response.body.data[0]).toMatchObject({ name: "Work", color: "#6366F1", taskCount: 3 });
    // Prisma's internal field must not be sent to the client.
    expect(response.body.data[0]).not.toHaveProperty("_count");
    expect(prismaMock.category.findMany.mock.calls[0][0].orderBy).toEqual({ name: "asc" });
  });

  test("returns an empty list when there are no categories", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);

    const response = await request(app).get("/api/categories");

    expect(response.body).toEqual({ success: true, count: 0, data: [] });
  });

  test("hides internal details when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.category.findMany.mockRejectedValue(new Error("secret-host refused"));

    const response = await request(app).get("/api/categories");

    expect(response.status).toBe(500);
    expect(response.text).not.toContain("secret-host");
  });
});

describe("POST /api/categories", () => {
  test("creates a category with a clean name and an uppercase color", async () => {
    prismaMock.category.findFirst.mockResolvedValue(null);
    prismaMock.category.create.mockResolvedValue(makeCategory({ name: "Home", color: "#ABCDEF" }));

    const response = await request(app)
      .post("/api/categories")
      .send({ name: "  Home ", color: "#abcdef" });

    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({ name: "Home", color: "#ABCDEF", taskCount: 0 });
    expect(prismaMock.category.create.mock.calls[0][0].data).toEqual({
      name: "Home",
      nameKey: "home",
      color: "#ABCDEF",
      userId: USER_ID,
    });
  });

  test("the color is optional", async () => {
    prismaMock.category.findFirst.mockResolvedValue(null);
    prismaMock.category.create.mockResolvedValue(makeCategory());

    const response = await request(app).post("/api/categories").send({ name: "Work" });

    expect(response.status).toBe(201);
    expect(prismaMock.category.create.mock.calls[0][0].data).toEqual({
      name: "Work",
      nameKey: "work",
      userId: USER_ID,
    });
  });

  test("rejects a name that exists already, ignoring upper and lower case", async () => {
    prismaMock.category.findFirst.mockResolvedValue(makeCategory({ name: "Work" }));

    const response = await request(app).post("/api/categories").send({ name: "WORK" });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ success: false, message: DUPLICATE_MESSAGE });
    expect(prismaMock.category.findFirst).toHaveBeenCalledWith({
      where: { userId: USER_ID, nameKey: "work" },
    });
    expect(prismaMock.category.create).not.toHaveBeenCalled();
  });

  test("handles two identical categories created at the same moment", async () => {
    prismaMock.category.findFirst.mockResolvedValue(null);
    prismaMock.category.create.mockRejectedValue(makePrismaError("P2002"));

    const response = await request(app).post("/api/categories").send({ name: "Work" });

    expect(response.status).toBe(409);
  });

  test.each([
    ["a missing name", {}, "name is required and cannot be empty"],
    ["a name with only spaces", { name: "  " }, "name is required and cannot be empty"],
    ["a long name", { name: "a".repeat(51) }, "name must be 50 characters or fewer"],
    ["an invalid color", { name: "A", color: "blue" }, 'color must be a hex color like "#6366F1"'],
    ["an unknown field", { name: "A", icon: "star" }, "Unknown fields: icon"],
    ["a list instead of an object", [], "Request body must be a JSON object"],
  ])("rejects %s", async (description, body, expectedError) => {
    const response = await request(app).post("/api/categories").send(body);

    expect(response.status).toBe(400);
    expect(response.body.errors).toContain(expectedError);
  });

  test("accepts a name of exactly 50 characters", async () => {
    prismaMock.category.findFirst.mockResolvedValue(null);
    prismaMock.category.create.mockResolvedValue(makeCategory());

    const response = await request(app)
      .post("/api/categories")
      .send({ name: "a".repeat(50) });

    expect(response.status).toBe(201);
  });
});

describe("PATCH /api/categories/:id", () => {
  test("renames a category and does not compare it with itself", async () => {
    prismaMock.category.findUnique.mockResolvedValue(makeCategory());
    prismaMock.category.findFirst.mockResolvedValue(null);
    prismaMock.category.update.mockResolvedValue(makeCategory({ name: "WORK" }));

    const response = await request(app)
      .patch(`/api/categories/${CATEGORY_ID}`)
      .send({ name: "WORK" });

    expect(response.status).toBe(200);
    expect(response.body.data.name).toBe("WORK");
    expect(prismaMock.category.findFirst).toHaveBeenCalledWith({
      where: { userId: USER_ID, nameKey: "work", id: { not: CATEGORY_ID } },
    });
  });

  test("changing only the color does not check the name", async () => {
    prismaMock.category.findUnique.mockResolvedValue(makeCategory());
    prismaMock.category.update.mockResolvedValue(makeCategory({ color: "#000000" }));

    const response = await request(app)
      .patch(`/api/categories/${CATEGORY_ID}`)
      .send({ color: "#000000" });

    expect(response.status).toBe(200);
    expect(prismaMock.category.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.category.update.mock.calls[0][0].data).toEqual({ color: "#000000" });
  });

  test("rejects the name of another category", async () => {
    prismaMock.category.findUnique.mockResolvedValue(makeCategory());
    prismaMock.category.findFirst.mockResolvedValue(makeCategory({ name: "Home" }));

    const response = await request(app)
      .patch(`/api/categories/${CATEGORY_ID}`)
      .send({ name: "home" });

    expect(response.status).toBe(409);
    expect(response.body.message).toBe(DUPLICATE_MESSAGE);
    expect(prismaMock.category.update).not.toHaveBeenCalled();
  });

  test("rejects an empty update", async () => {
    const response = await request(app).patch(`/api/categories/${CATEGORY_ID}`).send({});

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(["Provide at least one field to update"]);
  });
});

describe("DELETE /api/categories/:id", () => {
  test("deletes the category and reports how many tasks lost it", async () => {
    prismaMock.category.findUnique.mockResolvedValue(makeCategory({ taskCount: 4 }));
    prismaMock.category.delete.mockResolvedValue(makeCategory());

    const response = await request(app).delete(`/api/categories/${CATEGORY_ID}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ id: CATEGORY_ID, uncategorizedTaskCount: 4 });
    expect(prismaMock.category.delete).toHaveBeenCalledWith({
      where: { id: CATEGORY_ID, userId: USER_ID },
    });
  });
});

describe("invalid and missing categories", () => {
  test.each(["patch", "delete"])("%s with an invalid ID returns 400", async (method) => {
    const response = await request(app)[method]("/api/categories/not-an-id").send({ name: "A" });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Invalid category ID");
  });

  test.each(["patch", "delete"])("%s returns 404 for a missing category", async (method) => {
    prismaMock.category.findUnique.mockResolvedValue(null);

    const client = request(app);
    const response = await client[method](`/api/categories/${CATEGORY_ID}`).send({ name: "A" });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Category not found");
  });
});
