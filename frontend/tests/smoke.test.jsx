import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import App from "../src/App.jsx";
import { mockApi } from "./helpers/mockApi.js";
import { TEST_USER, makeTask } from "./helpers/testData.js";

// Pretend it is always 25 December 2026, 12:00 in India.
// Only the date is fake, so normal timers keep working.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00+05:30") });
});

afterEach(() => {
  vi.useRealTimers();
});

// The whole app from start to finish: load from the API, group the tasks, show them.
test("loads tasks from the API and shows each one in the right group", async () => {
  mockApi({
    "GET /tasks": [
      makeTask({ id: "task-1", title: "Pay the rent", dueDate: "2026-12-25T09:00:00+05:30" }),
      makeTask({ id: "task-2", title: "Call mum", dueDate: "2026-12-26T17:00:00+05:30" }),
    ],
    "GET /categories": [],
  });

  render(<App user={TEST_USER} />);

  // findBy... waits until the tasks have loaded.
  const overdueGroup = await screen.findByRole("region", { name: "Overdue" });
  const tomorrowGroup = screen.getByRole("region", { name: "Tomorrow" });

  expect(within(overdueGroup).getByText("Pay the rent")).toBeInTheDocument();
  expect(within(tomorrowGroup).getByText("Call mum")).toBeInTheDocument();
  expect(within(tomorrowGroup).queryByText("Pay the rent")).not.toBeInTheDocument();
});
