import { expect, test } from "vitest";
import request from "./helpers/request.js";
import app from "../src/app.js";
import { prismaMock } from "./helpers/prismaMock.js";
import { makeTask } from "./helpers/testData.js";

// One request through the whole backend: Express, routes, controller and date rules.
// Only the database is fake.
test("GET /api/tasks returns the tasks and marks late ones as overdue", async () => {
  const lateTask = makeTask({
    title: "Pay the electricity bill",
    dueDate: new Date("2020-01-01T06:00:00.000Z"),
  });
  prismaMock.task.findMany.mockResolvedValue([lateTask]);

  const response = await request(app).get("/api/tasks");

  expect(response.status).toBe(200);
  expect(response.body.success).toBe(true);
  expect(response.body.count).toBe(1);
  expect(response.body.data[0].title).toBe("Pay the electricity bill");
  // isOverdue is not stored in the database. The backend calculates it.
  expect(response.body.data[0].isOverdue).toBe(true);
  expect(prismaMock.task.findMany).toHaveBeenCalledTimes(1);
});
