// What happens when the backend can't be reached or refuses a change.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { apiError, failToConnect, getRequestBodies } from "../helpers/mockApi.js";
import { queryTaskGroup, renderApp } from "../helpers/renderApp.js";
import { makeCategory, makeSubtask, makeTask } from "../helpers/testData.js";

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

test("a refused name is also replaced in the open details, even when loading fails", async () => {
  const loadAnswers = [() => [milk], failToConnect];
  const { user } = await renderApp({
    answers: {
      "GET /tasks": () => loadAnswers.shift()(),
      [SAVE_TASK]: () => apiError(400, "Validation failed", ["title is wrong"]),
    },
  });

  await user.click(screen.getByText("Buy milk"));
  const details = screen.getByRole("dialog", { name: "Task details" });
  await user.type(within(details).getByLabelText("Task name"), " and bread");

  // Saving starts a moment after the last letter, so wait a little longer than usual.
  expect(await within(details).findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent(
    "title is wrong"
  );
  expect(within(details).getByLabelText("Task name")).toHaveValue("Buy milk");
  expect(within(queryTaskGroup("Today")).getByText("Buy milk")).toBeInTheDocument();
});

describe("a slow answer does not close a window that was opened later", () => {
  test("New task", async () => {
    const answer = Promise.withResolvers();
    const { user } = await renderApp({ answers: { "POST /tasks": () => answer.promise } });

    await user.keyboard("n");
    await user.keyboard("First{Enter}");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitUntilGone(() => screen.queryByRole("dialog"));
    await user.keyboard("n");
    await user.keyboard("Second");

    answer.resolve(makeTask({ id: "new-task", title: "First" }));

    expect(await screen.findByText("Added without a date")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog", { name: "New task" });
    expect(within(dialog).getByLabelText("Task name")).toHaveValue("Second");
    expect(within(dialog).getByRole("button", { name: "Add task" })).toBeEnabled();
  });

  test("New category", async () => {
    const answer = Promise.withResolvers();
    const home = makeCategory({ id: "home", name: "Home" });
    const { user } = await renderApp({
      tasks: [milk],
      answers: {
        "POST /categories": () => answer.promise,
        [SAVE_TASK]: (body) => ({ ...milk, ...body, category: home }),
      },
    });

    await user.click(screen.getByText("Buy milk"));
    await user.click(screen.getByRole("button", { name: "New category" }));
    await user.keyboard("Home{Enter}");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitUntilGone(() => screen.queryByRole("dialog", { name: "New category" }));
    await user.click(screen.getByRole("button", { name: "New category" }));
    await user.keyboard("Work");

    answer.resolve(home);

    expect(await within(queryTaskGroup("Today")).findByText("Home")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog", { name: "New category" });
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Work");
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
