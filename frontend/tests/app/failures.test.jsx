// What happens when the backend can't be reached or refuses a change.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { apiError, failToConnect, getRequestBodies } from "../helpers/mockApi.js";
import { queryTaskGroup, renderApp } from "../helpers/renderApp.js";
import { makeSubtask, makeTask } from "../helpers/testData.js";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00+05:30") });
});

afterEach(() => {
  vi.useRealTimers();
});

const SAVE_TASK = "PATCH /tasks/task-1";
const milk = makeTask({ title: "Buy milk", dueDate: "2026-12-25T18:00:00+05:30" });

function waitUntilGone(getElement) {
  return waitFor(() => expect(getElement()).not.toBeInTheDocument());
}

describe("loading", () => {
  test("Try again loads the tasks when the server is back", async () => {
    let isOnline = false;
    const { user } = await renderApp({
      answers: { "GET /tasks": () => (isOnline ? [milk] : failToConnect()) },
    });
    expect(screen.getByText("Couldn't load your tasks")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add task" })).toBeDisabled();

    isOnline = true;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Buy milk")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add task" })).toBeEnabled();
  });

  test("the N shortcut does nothing without loaded tasks", async () => {
    const { user } = await renderApp({ answers: { "GET /tasks": failToConnect } });

    await user.keyboard("n");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("saving", () => {
  test("a change is kept while offline and can be sent again", async () => {
    let isOnline = false;
    const { user } = await renderApp({
      tasks: [milk],
      answers: {
        [SAVE_TASK]: (body) => (isOnline ? { ...milk, ...body } : failToConnect()),
      },
    });

    await user.click(screen.getByRole("checkbox", { name: "Complete Buy milk" }));
    expect(await screen.findByText("Some changes aren't saved yet.")).toBeInTheDocument();
    // The task stays completed on screen.
    expect(screen.getByRole("region", { name: "Completed" })).toBeInTheDocument();

    isOnline = true;
    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitUntilGone(() => screen.queryByText("Some changes aren't saved yet."));
    expect(getRequestBodies(SAVE_TASK)).toEqual([{ status: "COMPLETED" }, { status: "COMPLETED" }]);
  });

  test("a refused change is explained and the real data is loaded again", async () => {
    let isDeletedElsewhere = false;
    const { user } = await renderApp({
      answers: {
        "GET /tasks": () => (isDeletedElsewhere ? [] : [milk]),
        [SAVE_TASK]: () => apiError(404, "Task not found"),
      },
    });

    isDeletedElsewhere = true;
    await user.click(screen.getByRole("checkbox", { name: "Complete Buy milk" }));

    expect(await screen.findByText("A change couldn't be saved.")).toBeInTheDocument();
    expect(screen.getByText("Task not found")).toBeInTheDocument();
    expect(await screen.findByText("Your list is clear")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText("A change couldn't be saved.")).not.toBeInTheDocument();
  });
});

test("a task that can't be created stays in the window and can be sent again", async () => {
  let isOnline = false;
  const { user } = await renderApp({
    answers: {
      "POST /tasks": (body) => {
        return isOnline ? makeTask({ id: "new-task", ...body }) : failToConnect();
      },
    },
  });

  await user.keyboard("n");
  await user.keyboard("Call mum{Enter}");
  const dialog = screen.getByRole("dialog", { name: "New task" });
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Can't reach the server.");
  expect(within(dialog).getByLabelText("Task name")).toHaveValue("Call mum");
  expect(screen.getByText('"Call mum" was not added.')).toBeInTheDocument();

  isOnline = true;
  await user.click(within(dialog).getByRole("button", { name: "Add task" }));

  expect(await screen.findByText("Added without a date")).toBeInTheDocument();
  await waitUntilGone(() => screen.queryByRole("dialog"));
});

test("a task that can't be deleted stays in the list", async () => {
  const { user } = await renderApp({
    tasks: [milk],
    answers: {
      "DELETE /tasks/task-1": () => apiError(500, "Something went wrong on the server"),
    },
  });

  await user.click(screen.getByText("Buy milk"));
  await user.click(screen.getByRole("button", { name: "Delete" }));
  const question = screen.getByRole("dialog", { name: "Delete this task?" });
  await user.click(within(question).getByRole("button", { name: "Delete task" }));

  expect(await within(question).findByRole("alert")).toHaveTextContent(
    "Something went wrong on the server"
  );
  expect(within(queryTaskGroup("Today")).getByText("Buy milk")).toBeInTheDocument();
});

test("a subtask tick is removed again when saving fails", async () => {
  const { user } = await renderApp({
    tasks: [{ ...milk, subtasks: [makeSubtask({ title: "Find a bag" })] }],
    answers: { "PATCH /subtasks/subtask-1": failToConnect },
  });

  await user.click(screen.getByText("Buy milk"));
  await user.click(screen.getByRole("checkbox", { name: "Find a bag" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save the subtask.");
  expect(screen.getByRole("checkbox", { name: "Find a bag" })).not.toBeChecked();
});
