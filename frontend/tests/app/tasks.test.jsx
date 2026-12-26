// The most important things a user does with tasks, tested in the whole app.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { getRequestBodies } from "../helpers/mockApi.js";
import { findTaskGroup, renderApp } from "../helpers/renderApp.js";
import { makeSubtask, makeTask } from "../helpers/testData.js";

const SAVE_TASK = "PATCH /tasks/task-1";

// It is always Friday, 25 December 2026, 12:00 in India. Normal timers keep working.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00+05:30") });
});

afterEach(() => {
  vi.useRealTimers();
});

const milk = makeTask({ title: "Buy milk", dueDate: "2026-12-25T18:00:00+05:30" });

function waitUntilGone(getElement) {
  return waitFor(() => expect(getElement()).not.toBeInTheDocument());
}

async function openDetails(user, title) {
  await user.click(screen.getByText(title));
  return screen.getByRole("dialog", { name: "Task details" });
}

describe("creating a task", () => {
  const createAnswer = {
    "POST /tasks": (body) => makeTask({ id: "new-task", ...body }),
    "DELETE /tasks/new-task": { id: "new-task" },
  };

  test("adds it to the right group", async () => {
    const { user } = await renderApp({ answers: createAnswer });

    await user.click(screen.getByRole("button", { name: "Add task" }));
    await user.keyboard("Call mum tomorrow 5pm{Enter}");

    expect(await screen.findByText("Added to Tomorrow")).toBeInTheDocument();
    expect(within(await findTaskGroup("Tomorrow")).getByText("Call mum")).toBeInTheDocument();
    expect(getRequestBodies("POST /tasks")).toEqual([
      { title: "Call mum", dueDate: "2026-12-26T11:30:00.000Z" },
    ]);
    await waitUntilGone(() => screen.queryByRole("dialog"));
  });

  test("View shows the new task, and the keyboard continues there", async () => {
    const { user } = await renderApp({ tasks: [milk], answers: createAnswer });

    await user.keyboard("n");
    await user.keyboard("Call mum tomorrow{Enter}");
    await user.click(await screen.findByRole("button", { name: "View" }));

    expect(
      screen.getByRole("button", { name: "More task groups, showing Tomorrow" })
    ).toBeInTheDocument();
    expect(screen.queryByText("Buy milk")).not.toBeInTheDocument();
    expect(screen.getByText("Call mum").closest("button")).toHaveFocus();
  });

  test("Undo deletes the new task again", async () => {
    const { user } = await renderApp({ answers: createAnswer });

    await user.keyboard("n");
    await user.keyboard("Call mum{Enter}");
    expect(await screen.findByText("Added without a date")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(await screen.findByText("Your list is clear")).toBeInTheDocument();
    expect(getRequestBodies("DELETE /tasks/new-task")).toHaveLength(1);
  });

  test("pressing Enter twice sends only one request", async () => {
    const answer = Promise.withResolvers();
    const { user } = await renderApp({ answers: { "POST /tasks": () => answer.promise } });

    await user.keyboard("n");
    await user.keyboard("Call mum{Enter}{Enter}");
    answer.resolve(makeTask({ id: "new-task", title: "Call mum" }));

    const group = await findTaskGroup("No date");
    expect(within(group).getAllByRole("listitem")).toHaveLength(1);
    expect(getRequestBodies("POST /tasks")).toHaveLength(1);
  });
});

describe("editing a task", () => {
  test("saves the new name automatically", async () => {
    const { user } = await renderApp({ tasks: [milk] });

    const details = await openDetails(user, "Buy milk");
    await user.type(within(details).getByLabelText("Task name"), " and bread");
    expect(within(details).getByText("Saving…")).toBeInTheDocument();

    // Saving starts a moment after the last letter, so wait a little longer than usual.
    expect(await within(details).findByText("Saved", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(getRequestBodies(SAVE_TASK).at(-1)).toEqual({ title: "Buy milk and bread" });

    await user.click(within(details).getByRole("button", { name: "Close" }));
    await waitUntilGone(() => screen.queryByRole("dialog"));
    expect(screen.getByText("Buy milk and bread")).toBeInTheDocument();
  });

  test("a new priority appears in the list", async () => {
    const { user } = await renderApp({ tasks: [milk] });

    const details = await openDetails(user, "Buy milk");
    await user.selectOptions(within(details).getByLabelText("Priority"), "URGENT");

    expect(within(await findTaskGroup("Today")).getByText("Urgent")).toBeInTheDocument();
    await waitFor(() => expect(getRequestBodies(SAVE_TASK)).toEqual([{ priority: "URGENT" }]));
  });
});

describe("completing and reopening", () => {
  test("a completed task moves to Completed, and Undo brings it back", async () => {
    const { user } = await renderApp({ tasks: [milk] });

    await user.click(screen.getByRole("checkbox", { name: "Complete Buy milk" }));

    expect(await screen.findByText("Task completed")).toBeInTheDocument();
    await waitUntilGone(() => screen.queryByRole("checkbox", { name: "Complete Buy milk" }));
    expect(await findTaskGroup("Completed")).toBeInTheDocument();
    await waitFor(() => expect(getRequestBodies(SAVE_TASK)).toEqual([{ status: "COMPLETED" }]));

    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(within(await findTaskGroup("Today")).getByText("Buy milk")).toBeInTheDocument();
    await waitFor(() => {
      expect(getRequestBodies(SAVE_TASK)).toEqual([{ status: "COMPLETED" }, { status: "PENDING" }]);
    });
  });

  test("a completed task can be reopened", async () => {
    const { user } = await renderApp({ tasks: [{ ...milk, status: "COMPLETED" }] });

    await user.click(screen.getByRole("button", { name: "Completed" }));
    await user.click(screen.getByRole("checkbox", { name: "Reopen Buy milk" }));

    expect(await screen.findByText("Task reopened")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^All/ }));
    expect(within(await findTaskGroup("Today")).getByText("Buy milk")).toBeInTheDocument();
    await waitFor(() => expect(getRequestBodies(SAVE_TASK)).toEqual([{ status: "PENDING" }]));
  });

  test("today's progress changes when a task is completed", async () => {
    const { user } = await renderApp({ tasks: [milk] });
    expect(screen.getByText("0 of 1")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Complete Buy milk" }));

    expect(await screen.findByText("1 of 1")).toBeInTheDocument();
  });

  test("completing from the details closes them", async () => {
    const { user } = await renderApp({ tasks: [milk] });

    const details = await openDetails(user, "Buy milk");
    await user.click(within(details).getByRole("button", { name: "Complete" }));

    expect(await screen.findByText("Task completed")).toBeInTheDocument();
    await waitUntilGone(() => screen.queryByRole("dialog"));
    await waitFor(() => expect(getRequestBodies(SAVE_TASK)).toEqual([{ status: "COMPLETED" }]));
  });
});

describe("deleting a task", () => {
  async function askToDelete(user) {
    const details = await openDetails(user, "Buy milk");
    await user.click(within(details).getByRole("button", { name: "Delete" }));
    return screen.getByRole("dialog", { name: "Delete this task?" });
  }

  test("happens only after confirming", async () => {
    const { user } = await renderApp({ tasks: [milk] });

    const question = await askToDelete(user);
    expect(question).toHaveTextContent('"Buy milk" and its subtasks will be permanently deleted.');
    expect(getRequestBodies("DELETE /tasks/task-1")).toHaveLength(0);
    await user.click(within(question).getByRole("button", { name: "Delete task" }));

    expect(await screen.findByText("Task deleted")).toBeInTheDocument();
    expect(await screen.findByText("Your list is clear")).toBeInTheDocument();
    await waitUntilGone(() => screen.queryByRole("dialog"));
    expect(getRequestBodies("DELETE /tasks/task-1")).toHaveLength(1);
  });

  test("can be cancelled", async () => {
    const { user } = await renderApp({ tasks: [milk] });

    const question = await askToDelete(user);
    await user.click(within(question).getByRole("button", { name: "Cancel" }));

    await waitUntilGone(() => screen.queryByRole("dialog", { name: "Delete this task?" }));
    expect(within(await findTaskGroup("Today")).getByText("Buy milk")).toBeInTheDocument();
    expect(getRequestBodies("DELETE /tasks/task-1")).toHaveLength(0);
  });
});

describe("subtasks", () => {
  test("can be added, ticked and deleted", async () => {
    const { user } = await renderApp({
      tasks: [milk],
      answers: {
        "POST /tasks/task-1/subtasks": (body) => makeSubtask(body),
        "PATCH /subtasks/subtask-1": (body) => makeSubtask({ title: "Find a bag", ...body }),
        "DELETE /subtasks/subtask-1": { id: "subtask-1" },
      },
    });
    const details = await openDetails(user, "Buy milk");

    await user.type(within(details).getByLabelText("New subtask"), "Find a bag{Enter}");
    const checkbox = await within(details).findByRole("checkbox", { name: "Find a bag" });
    expect(within(details).getByText("0/1")).toBeInTheDocument();

    await user.click(checkbox);
    expect(checkbox).toBeChecked();
    // The number in the task list changes as well.
    expect(within(await findTaskGroup("Today")).getByText("1/1")).toBeInTheDocument();

    await user.click(within(details).getByRole("button", { name: "Delete subtask Find a bag" }));
    await waitUntilGone(() => within(details).queryByRole("checkbox", { name: "Find a bag" }));

    expect(getRequestBodies("POST /tasks/task-1/subtasks")).toEqual([{ title: "Find a bag" }]);
    expect(getRequestBodies("PATCH /subtasks/subtask-1")).toEqual([{ isCompleted: true }]);
    expect(getRequestBodies("DELETE /subtasks/subtask-1")).toHaveLength(1);
  });
});
