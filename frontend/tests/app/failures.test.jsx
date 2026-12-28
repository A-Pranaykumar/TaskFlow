// What happens when the backend can't be reached or refuses a change.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import {
  apiError,
  failToConnect,
  getRequestBodies,
  setOnline,
  strangeAnswer,
  tooManyRequests,
} from "../helpers/mockApi.js";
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
    expect(await screen.findByText("Some changes may not be saved yet.")).toBeInTheDocument();
    // The task stays completed on screen.
    expect(screen.getByRole("region", { name: "Completed" })).toBeInTheDocument();

    isOnline = true;
    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitUntilGone(() => screen.queryByText("Some changes may not be saved yet."));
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

test.each([
  [401, "Sign in again"],
  [403, "You don't have permission"],
])(
  "after status %i the text stays in the open details, with the reason",
  async (status, reason) => {
    const saveAnswers = [() => strangeAnswer(status), (body) => ({ ...milk, ...body })];
    const { user } = await renderApp({
      tasks: [milk],
      answers: { [SAVE_TASK]: (body) => saveAnswers.shift()(body) },
    });

    await user.click(screen.getByText("Buy milk"));
    const details = screen.getByRole("dialog", { name: "Task details" });
    await user.type(within(details).getByLabelText("Description"), "Two bottles");

    expect(await within(details).findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent(
      reason
    );
    expect(within(details).getByLabelText("Description")).toHaveValue("Two bottles");
    expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);

    await user.click(within(details).getByRole("button", { name: "Retry" }));
    expect(await within(details).findByText("Saved")).toBeInTheDocument();
    expect(within(details).queryByRole("alert")).not.toBeInTheDocument();
  }
);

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

describe("too many requests (429)", () => {
  function waitThirtySeconds() {
    vi.setSystemTime(Date.now() + 30 * 1000);
  }

  test("an edit stays in the details, with an explanation and a Retry button", async () => {
    const saveAnswers = [() => tooManyRequests("30"), (body) => ({ ...milk, ...body })];
    const { user } = await renderApp({
      tasks: [milk],
      answers: { [SAVE_TASK]: (body) => saveAnswers.shift()(body) },
    });

    await user.click(screen.getByText("Buy milk"));
    const details = screen.getByRole("dialog", { name: "Task details" });
    await user.type(within(details).getByLabelText("Task name"), " and bread");

    const message = await within(details).findByRole("alert", {}, { timeout: 3000 });
    expect(message).toHaveTextContent(/Please wait \d+ seconds.*Your edits are kept on this page/);
    expect(within(details).getByLabelText("Task name")).toHaveValue("Buy milk and bread");
    // The same explanation is on the page behind the details.
    expect(screen.getByText("Some changes may not be saved yet.")).toBeInTheDocument();
    expect(screen.queryByText("A change couldn't be saved.")).not.toBeInTheDocument();

    waitThirtySeconds();
    await user.click(within(details).getByRole("button", { name: "Retry" }));

    expect(await within(details).findByText("Saved")).toBeInTheDocument();
    expect(within(details).queryByRole("alert")).not.toBeInTheDocument();
    expect(getRequestBodies(SAVE_TASK)).toHaveLength(2);
  });

  test("a new task is kept after closing the window and can be added later", async () => {
    const answer = Promise.withResolvers();
    const createAnswers = [() => answer.promise, (body) => makeTask({ id: "new-task", ...body })];
    const { user } = await renderApp({
      answers: { "POST /tasks": (body) => createAnswers.shift()(body) },
    });

    await user.keyboard("n");
    await user.keyboard("Call mum tomorrow 5pm{Enter}");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitUntilGone(() => screen.queryByRole("dialog"));
    answer.resolve(tooManyRequests("30"));

    expect(await screen.findByText('"Call mum" was not added.')).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit again" }));
    const dialog = screen.getByRole("dialog", { name: "New task" });
    expect(within(dialog).getByLabelText("Task name")).toHaveValue("Call mum");

    // Too early: nothing is sent, and the text stays.
    await user.click(within(dialog).getByRole("button", { name: "Add task" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Too many requests");
    expect(getRequestBodies("POST /tasks")).toHaveLength(1);

    waitThirtySeconds();
    await user.click(within(dialog).getByRole("button", { name: "Add task" }));

    expect(await screen.findByText("Added to Tomorrow")).toBeInTheDocument();
    expect(screen.queryByText('"Call mum" was not added.')).not.toBeInTheDocument();
    // The same task and date both times, and only one of them was accepted.
    const [firstBody, secondBody] = getRequestBodies("POST /tasks");
    expect(firstBody.title).toBe("Call mum");
    expect(new Date(firstBody.dueDate)).toEqual(new Date("2026-12-26T17:00:00+05:30"));
    expect(secondBody).toEqual(firstBody);
    expect(getRequestBodies("POST /tasks")).toHaveLength(2);
  });

  test("several failed tasks are kept until the user discards them", async () => {
    const { user } = await renderApp({ answers: { "POST /tasks": () => tooManyRequests("30") } });

    for (const title of ["First", "Second"]) {
      await user.keyboard("n");
      await user.keyboard(`${title}{Enter}`);
      await screen.findByText(`"${title}" was not added.`);
      await user.click(screen.getByRole("button", { name: "Close" }));
      await waitUntilGone(() => screen.queryByRole("dialog"));
    }

    await user.click(screen.getAllByRole("button", { name: "Discard" })[0]);

    expect(screen.queryByText('"First" was not added.')).not.toBeInTheDocument();
    expect(screen.getByText('"Second" was not added.')).toBeInTheDocument();
  });

  test("a failed category or subtask is reported even after its window was closed", async () => {
    const categoryAnswer = Promise.withResolvers();
    const subtaskAnswer = Promise.withResolvers();
    const { user } = await renderApp({
      tasks: [milk],
      answers: {
        "POST /categories": () => categoryAnswer.promise,
        "POST /tasks/task-1/subtasks": () => subtaskAnswer.promise,
      },
    });

    await user.click(screen.getByText("Buy milk"));
    await user.type(screen.getByLabelText("New subtask"), "Find a bag{Enter}");
    await user.click(screen.getByRole("button", { name: "New category" }));
    await user.keyboard("Home{Enter}");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitUntilGone(() => screen.queryByRole("dialog", { name: "New category" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitUntilGone(() => screen.queryByRole("dialog"));

    categoryAnswer.resolve(tooManyRequests("30"));
    expect(await screen.findByText('Category "Home" was not saved.')).toBeInTheDocument();
    subtaskAnswer.resolve(tooManyRequests("30"));
    expect(await screen.findByText('Subtask "Find a bag" was not added.')).toBeInTheDocument();
  });
});

test("a task that can't be created stays in the window and can be sent again", async () => {
  const { user } = await renderApp({
    answers: { "POST /tasks": (body) => makeTask({ id: "new-task", ...body }) },
  });

  setOnline(false);
  await user.keyboard("n");
  await user.keyboard("Call mum{Enter}");
  const dialog = screen.getByRole("dialog", { name: "New task" });
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Can't reach the server.");
  expect(within(dialog).getByLabelText("Task name")).toHaveValue("Call mum");
  expect(screen.getByText('"Call mum" was not added.')).toBeInTheDocument();

  setOnline(true);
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

test("subtask messages don't claim more than we know", async () => {
  const { user } = await renderApp({
    tasks: [milk],
    answers: { "POST /tasks/task-1/subtasks": failToConnect },
  });

  await user.click(screen.getByText("Buy milk"));
  await user.type(screen.getByLabelText("New subtask"), "Find a bag{Enter}");

  expect(await screen.findByRole("alert")).toHaveTextContent("may still have been saved");
  expect(screen.getByRole("alert")).not.toHaveTextContent("Couldn't save");
  expect(screen.getByText('Subtask "Find a bag" may not have been added.')).toBeInTheDocument();
  expect(getRequestBodies("POST /tasks/task-1/subtasks")).toHaveLength(1);
});

test("a subtask tick is removed again when saving fails", async () => {
  const { user } = await renderApp({
    tasks: [{ ...milk, subtasks: [makeSubtask({ title: "Find a bag" })] }],
    answers: { "PATCH /subtasks/subtask-1": failToConnect },
  });
  setOnline(false);

  await user.click(screen.getByText("Buy milk"));
  await user.click(screen.getByRole("checkbox", { name: "Find a bag" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save the subtask.");
  expect(screen.getByRole("checkbox", { name: "Find a bag" })).not.toBeChecked();
});
