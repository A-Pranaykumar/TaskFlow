import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import request from "../helpers/request.js";
import app from "../../src/app.js";
import { prismaMock } from "../helpers/prismaMock.js";
import { USER_ID } from "../helpers/testData.js";

const NOW = new Date("2026-12-25T12:00:00+05:30");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// The controller asks for these six numbers in this order.
function mockCounts({ total, completed, pending, inProgress, overdue, today }) {
  prismaMock.task.count
    .mockResolvedValueOnce(total)
    .mockResolvedValueOnce(completed)
    .mockResolvedValueOnce(pending)
    .mockResolvedValueOnce(inProgress)
    .mockResolvedValueOnce(overdue)
    .mockResolvedValueOnce(today);
}

describe("GET /api/dashboard/stats", () => {
  test("returns all numbers and rounds the percentage", async () => {
    mockCounts({ total: 3, completed: 2, pending: 1, inProgress: 0, overdue: 1, today: 2 });

    const response = await request(app).get("/api/dashboard/stats");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        totalTasks: 3,
        completedTasks: 2,
        pendingTasks: 1,
        inProgressTasks: 0,
        overdueTasks: 1,
        todayTasks: 2,
        completionPercentage: 67,
      },
    });
  });

  test("shows 0% when there are no tasks", async () => {
    mockCounts({ total: 0, completed: 0, pending: 0, inProgress: 0, overdue: 0, today: 0 });

    const response = await request(app).get("/api/dashboard/stats");

    expect(response.body.data.completionPercentage).toBe(0);
  });

  test("counts only tasks of the signed-in user, with the right conditions", async () => {
    mockCounts({ total: 0, completed: 0, pending: 0, inProgress: 0, overdue: 0, today: 0 });

    await request(app).get("/api/dashboard/stats");

    expect(prismaMock.task.count.mock.calls).toEqual([
      [{ where: { userId: USER_ID } }],
      [{ where: { userId: USER_ID, status: "COMPLETED" } }],
      [{ where: { userId: USER_ID, status: "PENDING" } }],
      [{ where: { userId: USER_ID, status: "IN_PROGRESS" } }],
      [{ where: { userId: USER_ID, dueDate: { lt: NOW }, status: { not: "COMPLETED" } } }],
      [
        {
          where: {
            userId: USER_ID,
            dueDate: {
              gte: new Date("2026-12-25T00:00:00+05:30"),
              lt: new Date("2026-12-26T00:00:00+05:30"),
            },
          },
        },
      ],
    ]);
  });

  test("hides internal details when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.task.count.mockRejectedValue(new Error("secret-host refused"));

    const response = await request(app).get("/api/dashboard/stats");

    expect(response.status).toBe(500);
    expect(response.text).not.toContain("secret-host");
  });
});
