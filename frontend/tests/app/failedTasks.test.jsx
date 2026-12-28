// New tasks that could not be added stay on the page until they are added or discarded.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../../src/App.jsx";
import {
  apiError,
  failToConnect,
  getRequestBodies,
  mockApi,
  neverAnswer,
  setOnline,
  strangeAnswer,
} from "../helpers/mockApi.js";
import { renderApp } from "../helpers/renderApp.js";
import { TEST_USER, makeTask } from "../helpers/testData.js";

const CREATE_TASK = "POST /tasks";

function getDialog() {
  return screen.getByRole("dialog", { name: "New task" });
}

async function closeDialog(user) {
  await user.click(within(getDialog()).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

async function addTask(user, text) {
  await user.keyboard("n");
  await user.keyboard(`${text}{Enter}`);
}

function isLeaveWarningShown() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("a task that could not be added", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00+05:30") });
    // Without a network, we are sure that nothing was added.
    setOnline(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("stays after Edit again and Close, with its name, date and time", async () => {
    const { user } = await renderApp({ answers: { [CREATE_TASK]: failToConnect } });
    await addTask(user, "Call mum tomorrow 5pm");
    await screen.findByText('"Call mum" was not added.');
    await closeDialog(user);

    // Twice, because the first time must not change anything.
    for (let round = 0; round < 2; round += 1) {
      await user.click(screen.getByRole("button", { name: "Edit again" }));
      expect(within(getDialog()).getByLabelText("Task name")).toHaveValue("Call mum");
      expect(
        within(getDialog()).getByRole("button", { name: /^Due Tomorrow, 5:00\sPM/ })
      ).toBeInTheDocument();
      await closeDialog(user);
      expect(screen.getAllByText('"Call mum" was not added.')).toHaveLength(1);
    }
    expect(getRequestBodies(CREATE_TASK)).toHaveLength(0);
  });

  test("is listed only once after failing again, with the newest text", async () => {
    const { user } = await renderApp({ answers: { [CREATE_TASK]: failToConnect } });
    await addTask(user, "Call mum");
    await screen.findByText('"Call mum" was not added.');
    await closeDialog(user);

    await user.click(screen.getByRole("button", { name: "Edit again" }));
    await user.type(within(getDialog()).getByLabelText("Task name"), " and dad{Enter}");
    expect(await screen.findByText('"Call mum and dad" was not added.')).toBeInTheDocument();
    await closeDialog(user);

    expect(screen.queryByText('"Call mum" was not added.')).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Edit again" })).toHaveLength(1);
  });

  test("disappears after it was added", async () => {
    const { user } = await renderApp({
      answers: {
        [CREATE_TASK]: (body) => makeTask({ id: "new-task", ...body }),
      },
    });
    await addTask(user, "Call mum tomorrow 5pm");
    await screen.findByText('"Call mum" was not added.');
    await closeDialog(user);

    setOnline(true);
    await user.click(screen.getByRole("button", { name: "Edit again" }));
    await user.click(within(getDialog()).getByRole("button", { name: "Add task" }));

    expect(await screen.findByText("Added to Tomorrow")).toBeInTheDocument();
    expect(screen.queryByText('"Call mum" was not added.')).not.toBeInTheDocument();
    expect(getRequestBodies(CREATE_TASK)).toEqual([
      { title: "Call mum", dueDate: "2026-12-26T11:30:00.000Z" },
    ]);
  });

  test("does not affect other failed tasks", async () => {
    const { user } = await renderApp({
      answers: {
        [CREATE_TASK]: (body) => makeTask({ id: "new-task", ...body }),
      },
    });
    for (const title of ["First", "Second", "Third"]) {
      await addTask(user, title);
      await screen.findByText(`"${title}" was not added.`);
      await closeDialog(user);
    }

    setOnline(true);
    await user.click(screen.getAllByRole("button", { name: "Edit again" })[1]);
    expect(within(getDialog()).getByLabelText("Task name")).toHaveValue("Second");
    await user.click(within(getDialog()).getByRole("button", { name: "Add task" }));
    await screen.findByText("Added without a date");
    await user.click(screen.getAllByRole("button", { name: "Discard" })[0]);

    expect(screen.queryByText('"First" was not added.')).not.toBeInTheDocument();
    expect(screen.queryByText('"Second" was not added.')).not.toBeInTheDocument();
    expect(screen.getByText('"Third" was not added.')).toBeInTheDocument();
  });

  test("can't be sent a second time while it is being sent", async () => {
    const answer = Promise.withResolvers();
    const { user } = await renderApp({ answers: { [CREATE_TASK]: () => answer.promise } });
    await addTask(user, "Call mum");
    await screen.findByText('"Call mum" was not added.');
    setOnline(true);
    await user.click(within(getDialog()).getByRole("button", { name: "Add task" }));
    await closeDialog(user);

    // The page offers nothing to press until we know the result.
    expect(screen.queryByRole("button", { name: "Edit again" })).not.toBeInTheDocument();
    expect(isLeaveWarningShown()).toBe(true);

    answer.reject(new TypeError("Failed to fetch"));
    expect(await screen.findByRole("button", { name: "Edit again" })).toBeInTheDocument();
    expect(getRequestBodies(CREATE_TASK)).toHaveLength(1);
  });

  test("warns before leaving the page until it is discarded", async () => {
    const { user } = await renderApp({ answers: { [CREATE_TASK]: failToConnect } });
    expect(isLeaveWarningShown()).toBe(false);

    await addTask(user, "Call mum");
    await screen.findByText('"Call mum" was not added.');
    await closeDialog(user);
    expect(isLeaveWarningShown()).toBe(true);

    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(isLeaveWarningShown()).toBe(false);
  });
});

describe("when we can't know if the task was added", () => {
  const callMum = makeTask({ id: "new-task", title: "Call mum" });

  test("a wait that is too long loads the list again and warns about a possible copy", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const loadAnswers = [[], [callMum]];
    mockApi({
      "GET /tasks": () => loadAnswers.shift(),
      "GET /categories": [],
      [CREATE_TASK]: neverAnswer,
    });
    async function passTime(milliseconds) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(milliseconds);
      });
    }
    render(<App user={TEST_USER} />);
    await passTime(10);

    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Call mum" } });
    fireEvent.submit(screen.getByLabelText("Task name").closest("form"));
    await passTime(15000);
    await passTime(10);

    // The server had added it after all. The draft stays, because we can't be sure.
    expect(screen.getByText('"Call mum" may already be in your list.')).toBeInTheDocument();
    expect(screen.queryByText('"Call mum" was not added.')).not.toBeInTheDocument();
    expect(getRequestBodies(CREATE_TASK)).toHaveLength(1);
    vi.useRealTimers();
  });

  test("an unreadable answer is not called a failure", async () => {
    const { user } = await renderApp({ answers: { [CREATE_TASK]: () => strangeAnswer(201) } });

    await addTask(user, "Call mum");

    expect(await screen.findByText('"Call mum" may not have been added.')).toBeInTheDocument();
    expect(within(getDialog()).getByRole("alert")).toHaveTextContent("may still have been saved");
    expect(getRequestBodies(CREATE_TASK)).toHaveLength(1);
    // The list was loaded again to show what the server really has.
    await waitFor(() => expect(getRequestBodies("GET /tasks")).toHaveLength(2));
  });

  test.each([
    ["the connection fails", failToConnect],
    ["the server has a problem", () => apiError(500, "Something went wrong on the server")],
    ["a server in between has a problem", () => strangeAnswer(502)],
  ])("the message stays honest when %s", async (description, failure) => {
    let list = [];
    const { user } = await renderApp({
      answers: {
        "GET /tasks": () => list,
        [CREATE_TASK]: () => {
          // The task was saved, but the good news never arrives.
          list = [callMum];
          return failure();
        },
      },
    });

    await addTask(user, "Call mum");

    expect(await screen.findByText('"Call mum" may already be in your list.')).toBeInTheDocument();
    expect(screen.queryByText('"Call mum" was not added.')).not.toBeInTheDocument();
    expect(within(getDialog()).getByRole("alert")).toHaveTextContent("may still have been saved");
    expect(getRequestBodies(CREATE_TASK)).toHaveLength(1);
  });

  describe("adding it again", () => {
    // The first attempt gets no answer. Later ones work.
    async function failOnce() {
      const answers = [failToConnect];
      const view = await renderApp({
        answers: { [CREATE_TASK]: () => (answers.shift() || (() => callMum))() },
      });
      await addTask(view.user, "Call mum");
      await screen.findByText('"Call mum" may not have been added.');
      return view;
    }

    function findQuestion() {
      return screen.findByRole("dialog", { name: "Add this task again?" });
    }

    test("needs a confirmation, and Cancel sends nothing", async () => {
      const { user } = await failOnce();
      await waitFor(() => expect(getRequestBodies("GET /tasks")).toHaveLength(2));

      await user.click(within(getDialog()).getByRole("button", { name: "Add task" }));
      const question = await findQuestion();
      expect(question).toHaveTextContent('"Call mum" may already be in your list.');
      // The first check may have failed as well, so the list is loaded once more.
      await waitFor(() => expect(getRequestBodies("GET /tasks")).toHaveLength(3));

      await user.click(within(question).getByRole("button", { name: "Cancel" }));

      expect(getRequestBodies(CREATE_TASK)).toHaveLength(1);
      expect(within(getDialog()).getByLabelText("Task name")).toHaveValue("Call mum");
      expect(await within(getDialog()).findByRole("alert")).toHaveTextContent("not added again");
      expect(screen.getByText('"Call mum" may not have been added.')).toBeInTheDocument();
    });

    test("works after the confirmation", async () => {
      const { user } = await failOnce();

      await user.click(within(getDialog()).getByRole("button", { name: "Add task" }));
      await user.click(within(await findQuestion()).getByRole("button", { name: "Add again" }));

      expect(await screen.findByText("Added without a date")).toBeInTheDocument();
      expect(getRequestBodies(CREATE_TASK)).toHaveLength(2);
      expect(screen.queryByText('"Call mum" may not have been added.')).not.toBeInTheDocument();
    });

    test("also asks when the same name is typed into a new window", async () => {
      const { user } = await failOnce();
      await closeDialog(user);

      await addTask(user, "Call mum");

      expect(await findQuestion()).toBeInTheDocument();
      expect(getRequestBodies(CREATE_TASK)).toHaveLength(1);
    });

    test("another task needs no confirmation", async () => {
      const { user } = await failOnce();
      await closeDialog(user);

      await addTask(user, "Water plants");

      expect(await screen.findByText("Added without a date")).toBeInTheDocument();
      expect(getRequestBodies(CREATE_TASK)).toHaveLength(2);
    });
  });
});
