import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useTaskData } from "../../src/hooks/useTaskData.js";
import {
  apiError,
  failToConnect,
  getRequestBodies,
  mockApi,
  neverAnswer,
  setOnline,
  strangeAnswer,
  tooManyRequests,
} from "../helpers/mockApi.js";
import { makeCategory, makeSubtask, makeTask } from "../helpers/testData.js";

const SAVE_TASK = "PATCH /tasks/task-1";

// Timers are fake, so we can jump forward in time instead of waiting.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

// Moves time forward and lets React and all finished requests do their work.
async function passTime(milliseconds = 10) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
}

// Starts the hook with a fake backend and waits until the tasks are loaded.
async function loadHook({ tasks = [makeTask()], categories = [], answers = {} } = {}) {
  mockApi({ "GET /tasks": tasks, "GET /categories": categories, ...answers });
  const hook = renderHook(() => useTaskData());
  await passTime();
  return hook;
}

// True when the browser would ask before the page is closed.
function isLeaveWarningShown() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

// Runs a function of the hook that is expected to fail.
async function expectToFail(action, message) {
  await act(async () => {
    await expect(action()).rejects.toThrow(message);
  });
}

// ------------------------------------------------------
// ANOTHER LOGIN
// ------------------------------------------------------

test("signing in again loads the data and saves edits that had to wait", async () => {
  let isSignedIn = false;
  const loadTasks = vi.fn(() => [makeTask()]);
  mockApi({
    "GET /tasks": loadTasks,
    "GET /categories": [],
    [SAVE_TASK]: (changes) => {
      return isSignedIn ? makeTask(changes) : apiError(401, "Please sign in");
    },
  });
  const { result, rerender } = renderHook(({ count }) => useTaskData(count), {
    initialProps: { count: 1 },
  });
  await passTime();
  expect(loadTasks).toHaveBeenCalledOnce();

  act(() => result.current.saveTaskChanges("task-1", { title: "New title" }));
  await passTime();
  expect(result.current.saveStatuses["task-1"]).toBe("error");
  expect(result.current.hasUnsavedWork).toBe(true);

  isSignedIn = true;
  rerender({ count: 2 });
  await passTime();

  expect(getRequestBodies(SAVE_TASK)).toEqual([{ title: "New title" }, { title: "New title" }]);
  expect(result.current.saveStatuses["task-1"]).toBe("saved");
  expect(result.current.hasUnsavedWork).toBe(false);
  expect(loadTasks.mock.calls.length).toBeGreaterThan(1);
});

test("nothing that is still waiting is sent after the app was closed", async () => {
  const firstTick = Promise.withResolvers();
  const subtask = makeSubtask();
  const task = makeTask({ subtasks: [subtask] });
  const { result, unmount } = await loadHook({
    tasks: [task],
    answers: { "PATCH /subtasks/subtask-1": () => firstTick.promise },
  });

  // One delayed edit, one tick on its way, and one tick behind it.
  act(() => result.current.saveTaskChanges("task-1", { title: "Private" }, 600));
  const ticks = [];
  act(() => {
    ticks.push(result.current.toggleSubtask("task-1", subtask).catch((error) => error));
    ticks.push(result.current.toggleSubtask("task-1", subtask).catch((error) => error));
  });
  await passTime();
  unmount();
  firstTick.resolve({ ...subtask, isCompleted: true });
  await passTime(5000);

  expect(getRequestBodies(SAVE_TASK)).toEqual([]);
  expect(getRequestBodies("PATCH /subtasks/subtask-1")).toHaveLength(1);
  expect(await ticks[1]).toBeInstanceOf(Error);
});

// ------------------------------------------------------
// LOADING
// ------------------------------------------------------

describe("loading", () => {
  test("starts with loading and then has the tasks and categories", async () => {
    const task = makeTask();
    const category = makeCategory();
    mockApi({ "GET /tasks": [task], "GET /categories": [category] });

    const { result } = renderHook(() => useTaskData());
    expect(result.current.loadStatus).toBe("loading");

    await passTime();
    expect(result.current.loadStatus).toBe("ready");
    expect(result.current.tasks).toEqual([task]);
    expect(result.current.categories).toEqual([category]);
  });

  test("shows an error and can try again", async () => {
    const { result } = await loadHook({ answers: { "GET /tasks": failToConnect } });
    expect(result.current.loadStatus).toBe("error");
    expect(result.current.loadError).toContain("Can't reach the server");

    mockApi({ "GET /tasks": [makeTask()], "GET /categories": [] });
    act(() => result.current.retryLoading());
    expect(result.current.loadStatus).toBe("loading");

    await passTime();
    expect(result.current.loadStatus).toBe("ready");
    expect(result.current.tasks).toHaveLength(1);
  });

  test("also shows an error when only the categories fail", async () => {
    const { result } = await loadHook({
      answers: { "GET /categories": () => apiError(500, "Something went wrong on the server") },
    });

    expect(result.current.loadStatus).toBe("error");
    expect(result.current.loadError).toBe("Something went wrong on the server");
  });

  test("ignores a slow old answer that arrives after a newer one", async () => {
    const oldAnswer = Promise.withResolvers();
    const newAnswer = Promise.withResolvers();
    const answers = [oldAnswer, newAnswer];
    const { result } = await loadHook({
      answers: { "GET /tasks": () => answers.shift().promise },
    });

    act(() => result.current.retryLoading());
    newAnswer.resolve([makeTask({ title: "New" })]);
    await passTime();
    oldAnswer.resolve([makeTask({ title: "Old" })]);
    await passTime();

    expect(result.current.tasks[0].title).toBe("New");
  });

  test("ignores the answer after unmounting", async () => {
    const answer = Promise.withResolvers();
    const { result, unmount } = await loadHook({
      answers: { "GET /tasks": () => answer.promise },
    });

    unmount();
    answer.resolve([makeTask()]);
    await passTime();

    expect(result.current.loadStatus).toBe("loading");
    expect(result.current.tasks).toEqual([]);
  });
});

// ------------------------------------------------------
// SAVING
// ------------------------------------------------------

describe("saving a task", () => {
  test("shows the change before the server has answered", async () => {
    const answer = Promise.withResolvers();
    const { result } = await loadHook({ answers: { [SAVE_TASK]: () => answer.promise } });

    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    expect(result.current.tasks[0].title).toBe("New");
    expect(result.current.saveStatuses["task-1"]).toBe("saving");

    answer.resolve(makeTask({ title: "New" }));
    await passTime();
    expect(result.current.saveStatuses["task-1"]).toBe("saved");

    // The word "Saved" disappears after a moment.
    await passTime(2500);
    expect(result.current.saveStatuses["task-1"]).toBe("");
  });

  test("combines quick edits into one request", async () => {
    const { result } = await loadHook({ answers: { [SAVE_TASK]: (body) => makeTask(body) } });

    act(() => result.current.saveTaskChanges("task-1", { title: "N" }, 600));
    await passTime(400);
    act(() => result.current.saveTaskChanges("task-1", { title: "New" }, 600));
    act(() => result.current.saveTaskChanges("task-1", { priority: "HIGH" }, 600));

    await passTime(590);
    expect(getRequestBodies(SAVE_TASK)).toEqual([]);

    await passTime(10);
    expect(getRequestBodies(SAVE_TASK)).toEqual([{ title: "New", priority: "HIGH" }]);
  });

  test("an old answer never overwrites a newer edit", async () => {
    const firstAnswer = Promise.withResolvers();
    const secondAnswer = Promise.withResolvers();
    const answers = [firstAnswer, secondAnswer];
    const { result } = await loadHook({
      answers: { [SAVE_TASK]: () => answers.shift().promise },
    });

    act(() => result.current.saveTaskChanges("task-1", { title: "First" }));
    await passTime();
    act(() => result.current.saveTaskChanges("task-1", { title: "Second" }));
    await passTime();
    // The second request waits until the first one is finished.
    expect(getRequestBodies(SAVE_TASK)).toEqual([{ title: "First" }]);

    firstAnswer.resolve(makeTask({ title: "First" }));
    await passTime();
    expect(result.current.tasks[0].title).toBe("Second");
    expect(getRequestBodies(SAVE_TASK)).toEqual([{ title: "First" }, { title: "Second" }]);

    secondAnswer.resolve(makeTask({ title: "Second" }));
    await passTime();
    expect(result.current.tasks[0].title).toBe("Second");
    expect(result.current.saveStatuses["task-1"]).toBe("saved");
  });

  test("an answer does not remove subtasks that are on screen", async () => {
    const subtask = makeSubtask();
    const { result } = await loadHook({
      tasks: [makeTask({ subtasks: [subtask] })],
      answers: { [SAVE_TASK]: (body) => makeTask({ ...body, subtasks: [] }) },
    });

    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    await passTime();

    expect(result.current.tasks[0].subtasks).toEqual([subtask]);
  });

  test.each([
    ["the server can't be reached", failToConnect],
    ["the server has a problem", () => apiError(500, "Something went wrong on the server")],
  ])("keeps the edit when %s, and can retry", async (description, failure) => {
    const { result } = await loadHook({ answers: { [SAVE_TASK]: failure } });

    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    await passTime();
    expect(result.current.saveStatuses["task-1"]).toBe("error");
    expect(result.current.tasks[0].title).toBe("New");

    mockApi({ [SAVE_TASK]: (body) => makeTask(body) });
    act(() => result.current.retryFailedSaves());
    await passTime();

    expect(getRequestBodies(SAVE_TASK)).toEqual([{ title: "New" }, { title: "New" }]);
    expect(result.current.saveStatuses["task-1"]).toBe("saved");
  });

  test("a new edit after a failure sends the failed edit as well", async () => {
    const { result } = await loadHook({ answers: { [SAVE_TASK]: failToConnect } });
    act(() => result.current.saveTaskChanges("task-1", { title: "New", status: "PENDING" }));
    await passTime();

    mockApi({ [SAVE_TASK]: (body) => makeTask(body) });
    act(() => result.current.saveTaskChanges("task-1", { status: "COMPLETED" }));
    await passTime();

    expect(getRequestBodies(SAVE_TASK).at(-1)).toEqual({ title: "New", status: "COMPLETED" });
  });

  test("shows the real data again when the server refuses a change", async () => {
    const { result } = await loadHook({
      tasks: [makeTask({ title: "Original" })],
      answers: { [SAVE_TASK]: () => apiError(400, "Validation failed", ["title is wrong"]) },
    });

    act(() => result.current.saveTaskChanges("task-1", { title: "Refused" }));
    await passTime();

    expect(result.current.saveStatuses["task-1"]).toBe("refused");
    expect(result.current.refusedMessage).toBe("title is wrong");
    expect(result.current.tasks[0].title).toBe("Original");

    act(() => result.current.clearRefusedMessage());
    expect(result.current.refusedMessage).toBe("");
  });

  test("loading again does not lose edits that are still waiting", async () => {
    const { result } = await loadHook({
      tasks: [makeTask({ id: "task-1" }), makeTask({ id: "task-2" })],
      answers: {
        "PATCH /tasks/task-1": failToConnect,
        "PATCH /tasks/task-2": () => apiError(404, "Task not found"),
      },
    });

    act(() => result.current.saveTaskChanges("task-1", { title: "Still waiting" }));
    await passTime();
    // This refused change makes the hook load all tasks again.
    act(() => result.current.saveTaskChanges("task-2", { title: "Refused" }));
    await passTime();

    expect(result.current.tasks[0].title).toBe("Still waiting");
    expect(result.current.tasks[1].title).toBe("Example task");
  });

  test("warns before closing the tab only while something is not saved", async () => {
    const { result } = await loadHook({ answers: { [SAVE_TASK]: failToConnect } });
    expect(isLeaveWarningShown()).toBe(false);

    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    await passTime();
    expect(isLeaveWarningShown()).toBe(true);

    mockApi({ [SAVE_TASK]: (body) => makeTask(body) });
    act(() => result.current.retryFailedSaves());
    await passTime();
    expect(isLeaveWarningShown()).toBe(false);
  });
});

// ------------------------------------------------------
// CHANGES THAT ARE STILL BEING SENT
// ------------------------------------------------------

describe("a change that is still being sent counts as unsaved work", () => {
  const work = makeCategory();
  const subtask = makeSubtask();
  const tasks = [makeTask({ subtasks: [subtask] })];

  test.each([
    [
      "a new task",
      "POST /tasks",
      makeTask({ id: "new" }),
      (data) => data.createTask({ title: "New" }),
    ],
    ["a deleted task", "DELETE /tasks/task-1", {}, (data) => data.deleteTask("task-1")],
    [
      "a new subtask",
      "POST /tasks/task-1/subtasks",
      makeSubtask({ id: "new" }),
      (data) => data.createSubtask("task-1", "Step"),
    ],
    [
      "a renamed subtask",
      "PATCH /subtasks/subtask-1",
      subtask,
      (data) => data.renameSubtask("task-1", subtask, "Step"),
    ],
    ["a new category", "POST /categories", work, (data) => data.createCategory({ name: "Work" })],
    [
      "a changed category",
      "PATCH /categories/category-1",
      work,
      (data) => data.updateCategory(work.id, { name: "Work" }),
    ],
  ])("%s", async (description, requestName, savedData, runChange) => {
    const answer = Promise.withResolvers();
    const { result } = await loadHook({
      tasks,
      categories: [work],
      answers: { [requestName]: () => answer.promise },
    });
    expect(result.current.hasUnsavedWork).toBe(false);

    act(() => {
      runChange(result.current);
    });
    await passTime();
    expect(result.current.hasUnsavedWork).toBe(true);
    expect(isLeaveWarningShown()).toBe(true);

    answer.resolve(savedData);
    await passTime();
    expect(result.current.hasUnsavedWork).toBe(false);
    expect(isLeaveWarningShown()).toBe(false);
  });

  test("ticks that wait for their turn count until the last one is done", async () => {
    const answers = [Promise.withResolvers(), Promise.withResolvers()];
    const nextAnswers = [...answers];
    const { result } = await loadHook({
      tasks,
      answers: { "PATCH /subtasks/subtask-1": () => nextAnswers.shift().promise },
    });

    act(() => {
      result.current.toggleSubtask("task-1", subtask);
      result.current.toggleSubtask("task-1", { ...subtask, isCompleted: true }).catch(() => {});
    });
    await passTime();
    expect(result.current.hasUnsavedWork).toBe(true);

    answers[0].resolve(subtask);
    await passTime();
    expect(result.current.hasUnsavedWork).toBe(true);

    // A tick that failed is undone on the screen, so nothing is left to save.
    answers[1].resolve(apiError(500, "Server problem"));
    await passTime();
    expect(result.current.hasUnsavedWork).toBe(false);
  });
});

// ------------------------------------------------------
// TOO MANY REQUESTS (HTTP 429)
// ------------------------------------------------------

describe("after too many requests", () => {
  const NOW = new Date("2026-12-25T06:30:00Z").getTime();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: NOW });
  });

  test("edits are kept, combined with newer ones, and sent only after pressing Retry", async () => {
    const answer = Promise.withResolvers();
    const saveAnswers = [() => answer.promise, (body) => makeTask(body)];
    const { result } = await loadHook({
      answers: { [SAVE_TASK]: (body) => saveAnswers.shift()(body) },
    });

    act(() => result.current.saveTaskChanges("task-1", { title: "First", priority: "HIGH" }));
    await passTime();
    // The user keeps editing while the first request is still running.
    act(() => result.current.saveTaskChanges("task-1", { title: "Second" }));
    await passTime();
    answer.resolve(tooManyRequests("30"));
    await passTime();

    expect(result.current.tasks[0]).toMatchObject({ title: "Second", priority: "HIGH" });
    expect(result.current.saveStatuses["task-1"]).toBe("error");
    expect(result.current.rateLimitMessage).toContain("Please wait 30 seconds");
    expect(result.current.refusedMessage).toBe("");

    // Editing and pressing Retry too early send nothing and lose nothing.
    act(() => result.current.saveTaskChanges("task-1", { title: "Third" }));
    await passTime();
    act(() => result.current.retryFailedSaves());
    await passTime();
    expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);
    expect(result.current.tasks[0].title).toBe("Third");
    expect(result.current.saveStatuses["task-1"]).toBe("error");

    // When the waiting time is over, nothing happens until the user presses Retry.
    await passTime(30000);
    expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);
    act(() => result.current.retryFailedSaves());
    await passTime();

    expect(getRequestBodies(SAVE_TASK)[1]).toEqual({ title: "Third", priority: "HIGH" });
    expect(result.current.saveStatuses["task-1"]).toBe("saved");
    // The list was never loaded again, because nothing was refused for good.
    expect(getRequestBodies("GET /tasks")).toHaveLength(1);
  });

  test("a later connection problem no longer mentions waiting", async () => {
    const saveAnswers = [() => tooManyRequests("5"), failToConnect];
    const { result } = await loadHook({ answers: { [SAVE_TASK]: () => saveAnswers.shift()() } });
    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    await passTime();
    expect(result.current.rateLimitMessage).not.toBe("");

    await passTime(5000);
    act(() => result.current.retryFailedSaves());
    await passTime();

    expect(result.current.saveStatuses["task-1"]).toBe("error");
    expect(result.current.rateLimitMessage).toBe("");
  });

  test("a new task is sent only once and never by itself", async () => {
    const { result } = await loadHook({ answers: { "POST /tasks": () => tooManyRequests("30") } });

    await expectToFail(() => result.current.createTask({ title: "New" }), "Please wait 30 seconds");
    await expectToFail(() => result.current.createTask({ title: "New" }), "Too many requests");
    await passTime(60000);

    expect(getRequestBodies("POST /tasks")).toEqual([{ title: "New" }]);
    expect(result.current.tasks).toHaveLength(1);
  });

  test("a task that can't be deleted yet stays, together with its edits", async () => {
    const { result } = await loadHook({
      answers: { "DELETE /tasks/task-1": () => tooManyRequests("30") },
    });
    act(() => result.current.saveTaskChanges("task-1", { title: "New" }, 600));

    await expectToFail(() => result.current.deleteTask("task-1"), "Too many requests");
    await passTime();

    expect(result.current.tasks[0].title).toBe("New");
    expect(result.current.saveStatuses["task-1"]).toBe("error");
    expect(getRequestBodies(SAVE_TASK)).toEqual([]);
  });

  test("loading explains the waiting time and can be tried again", async () => {
    const loadAnswers = [tooManyRequests("30"), [makeTask()]];
    const { result } = await loadHook({ answers: { "GET /tasks": () => loadAnswers.shift() } });
    expect(result.current.loadStatus).toBe("error");
    expect(result.current.loadError).toContain("Please wait 30 seconds");

    await passTime(30000);
    act(() => result.current.retryLoading());
    await passTime();

    expect(result.current.loadStatus).toBe("ready");
  });
});

// ------------------------------------------------------
// REFUSED CHANGES AND OUTDATED ANSWERS
// ------------------------------------------------------

describe("after a refused change", () => {
  const original = makeTask({ title: "Original" });

  test("the last saved version returns, even when loading again fails", async () => {
    const loadAnswers = [() => [original], failToConnect];
    const { result } = await loadHook({
      answers: {
        "GET /tasks": () => loadAnswers.shift()(),
        [SAVE_TASK]: (body) => {
          return body.title === "Bad" ? apiError(400, "Refused") : { ...original, ...body };
        },
      },
    });

    // The first edit is saved, so it is now part of the last saved version.
    act(() => result.current.saveTaskChanges("task-1", { priority: "HIGH" }));
    await passTime();
    act(() => result.current.saveTaskChanges("task-1", { title: "Bad" }));
    await passTime();

    expect(result.current.tasks[0]).toMatchObject({ title: "Original", priority: "HIGH" });
    expect(result.current.saveStatuses["task-1"]).toBe("refused");
    expect(result.current.refusalCounts["task-1"]).toBe(1);
    expect(result.current.loadStatus).toBe("ready");
  });

  test("a newer edit is kept, and saving it ends with Saved", async () => {
    const firstAnswer = Promise.withResolvers();
    const secondAnswer = Promise.withResolvers();
    const saveAnswers = [firstAnswer, secondAnswer];
    let savedTask = original;
    const { result } = await loadHook({
      answers: {
        "GET /tasks": () => [savedTask],
        [SAVE_TASK]: () => saveAnswers.shift().promise,
      },
    });

    act(() => result.current.saveTaskChanges("task-1", { title: "Bad" }));
    await passTime();
    act(() => result.current.saveTaskChanges("task-1", { priority: "HIGH" }));
    await passTime();

    firstAnswer.resolve(apiError(400, "Refused"));
    await passTime();
    expect(result.current.tasks[0]).toMatchObject({ title: "Original", priority: "HIGH" });

    savedTask = { ...original, priority: "HIGH" };
    secondAnswer.resolve(savedTask);
    await passTime();
    expect(getRequestBodies(SAVE_TASK)).toEqual([{ title: "Bad" }, { priority: "HIGH" }]);
    expect(result.current.saveStatuses["task-1"]).toBe("saved");
    expect(result.current.tasks[0]).toMatchObject({ title: "Original", priority: "HIGH" });
  });

  // In these tests a refused change to task-1 starts loading everything again.
  // Before that slow answer arrives, the user changes something else.
  async function startSlowReload(answers) {
    const task2 = makeTask({ id: "task-2", title: "Second task" });
    const slowAnswer = Promise.withResolvers();
    // The third answer stays open, so we can see what is on screen before it arrives.
    const loadAnswers = [[original, task2], slowAnswer.promise, new Promise(() => {})];

    const { result } = await loadHook({
      answers: {
        "GET /tasks": () => loadAnswers.shift(),
        [SAVE_TASK]: () => apiError(400, "Refused"),
        ...answers,
      },
    });
    act(() => result.current.saveTaskChanges("task-1", { title: "Bad" }));
    await passTime();

    async function finishSlowReload() {
      slowAnswer.resolve([original, task2]);
      await passTime();
    }
    return { result, finishSlowReload };
  }

  test("an outdated list does not remove a new task", async () => {
    const newTask = makeTask({ id: "new-task" });
    const { result, finishSlowReload } = await startSlowReload({ "POST /tasks": newTask });

    await act(() => result.current.createTask({ title: "New" }));
    await finishSlowReload();

    expect(result.current.tasks.map((task) => task.id)).toEqual(["new-task", "task-1", "task-2"]);
    // The outdated answer was ignored, so the list is loaded once more.
    expect(getRequestBodies("GET /tasks")).toHaveLength(3);
  });

  test("an outdated list does not bring back a deleted task", async () => {
    const { result, finishSlowReload } = await startSlowReload({ "DELETE /tasks/task-2": {} });

    await act(() => result.current.deleteTask("task-2"));
    await finishSlowReload();

    expect(result.current.tasks.map((task) => task.id)).toEqual(["task-1"]);
  });

  test("an outdated list does not undo a newer saved edit", async () => {
    const { result, finishSlowReload } = await startSlowReload({
      "PATCH /tasks/task-2": (body) => makeTask({ id: "task-2", ...body }),
    });

    act(() => result.current.saveTaskChanges("task-2", { title: "Newer" }));
    await passTime();
    await finishSlowReload();

    expect(result.current.tasks[1].title).toBe("Newer");
  });

  test("a list that arrives during a save is loaded again after the save", async () => {
    const saveAnswer = Promise.withResolvers();
    const { result, finishSlowReload } = await startSlowReload({
      "PATCH /tasks/task-2": () => saveAnswer.promise,
    });

    act(() => result.current.saveTaskChanges("task-2", { title: "Newer" }));
    await passTime();
    await finishSlowReload();
    expect(result.current.tasks[1].title).toBe("Newer");
    expect(getRequestBodies("GET /tasks")).toHaveLength(2);

    saveAnswer.resolve(makeTask({ id: "task-2", title: "Newer" }));
    await passTime();
    expect(result.current.tasks[1].title).toBe("Newer");
    expect(getRequestBodies("GET /tasks")).toHaveLength(3);
  });
});

// ------------------------------------------------------
// ANSWERS THAT ARE NOT A REAL REFUSAL
// ------------------------------------------------------

describe("an edit is only undone when our backend refused it", () => {
  test.each([
    ["200 with HTML", () => strangeAnswer(200)],
    ["200 with broken JSON", () => strangeAnswer(200, "{")],
    ["200 without data", () => strangeAnswer(200, '{"success":true}')],
    ["401", () => strangeAnswer(401)],
    ["403", () => strangeAnswer(403)],
    ["404 with HTML", () => strangeAnswer(404)],
    ["408", () => strangeAnswer(408)],
    ["503 with HTML", () => strangeAnswer(503)],
  ])("%s keeps the edit, and Retry sends it once", async (description, answer) => {
    const { result } = await loadHook({ answers: { [SAVE_TASK]: answer } });

    act(() => result.current.saveTaskChanges("task-1", { description: "Long text" }));
    await passTime();

    expect(result.current.tasks[0].description).toBe("Long text");
    expect(result.current.saveStatuses["task-1"]).toBe("error");
    expect(result.current.refusalCounts["task-1"]).toBeUndefined();
    expect(result.current.refusedMessage).toBe("");

    // Nothing is sent again by itself, however long we wait.
    await passTime(120000);
    expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);

    mockApi({ [SAVE_TASK]: (body) => makeTask(body) });
    act(() => result.current.retryFailedSaves());
    await passTime();
    expect(getRequestBodies(SAVE_TASK)).toHaveLength(2);
    expect(getRequestBodies(SAVE_TASK)[1]).toEqual({ description: "Long text" });
    expect(result.current.saveStatuses["task-1"]).toBe("saved");
  });

  test("explains why an edit can't be saved, until another problem follows", async () => {
    const saveAnswers = [() => strangeAnswer(401), () => strangeAnswer(403), failToConnect];
    const { result } = await loadHook({ answers: { [SAVE_TASK]: () => saveAnswers.shift()() } });

    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    await passTime();
    expect(result.current.accessMessage).toContain("Sign in again");

    act(() => result.current.retryFailedSaves());
    await passTime();
    expect(result.current.accessMessage).toContain("You don't have permission");

    act(() => result.current.retryFailedSaves());
    await passTime();
    expect(result.current.accessMessage).toBe("");
    expect(result.current.tasks[0].title).toBe("New");
  });

  test("a failed deletion does not send a forbidden edit again", async () => {
    const { result } = await loadHook({
      answers: { [SAVE_TASK]: () => strangeAnswer(403), "DELETE /tasks/task-1": failToConnect },
    });
    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    await passTime();

    await expectToFail(() => result.current.deleteTask("task-1"), "The connection broke");
    await passTime();

    expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);
    expect(result.current.tasks[0].title).toBe("New");
    expect(result.current.saveStatuses["task-1"]).toBe("error");
  });

  test("a 404 page of the hosting platform does not remove the task", async () => {
    const { result } = await loadHook({
      answers: { "DELETE /tasks/task-1": () => strangeAnswer(404) },
    });

    await expectToFail(() => result.current.deleteTask("task-1"), "Request failed (404)");

    expect(result.current.tasks).toHaveLength(1);
  });

  test("an unreadable answer loads the list again and keeps the edit", async () => {
    const { result } = await loadHook({ answers: { [SAVE_TASK]: () => strangeAnswer(200) } });

    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    await passTime();

    expect(getRequestBodies("GET /tasks")).toHaveLength(2);
    expect(result.current.tasks[0].title).toBe("New");
    expect(result.current.saveStatuses["task-1"]).toBe("error");
  });
});

// ------------------------------------------------------
// CREATING AND DELETING
// ------------------------------------------------------

describe("creating and deleting tasks", () => {
  test("a new task is added at the top", async () => {
    const newTask = makeTask({ id: "new-task" });
    const { result } = await loadHook({ answers: { "POST /tasks": newTask } });

    await act(async () => {
      expect(await result.current.createTask({ title: "New" })).toEqual(newTask);
    });

    expect(result.current.tasks.map((task) => task.id)).toEqual(["new-task", "task-1"]);
  });

  test("a failed creation throws and adds nothing", async () => {
    const { result } = await loadHook({ answers: { "POST /tasks": failToConnect } });

    await expectToFail(() => result.current.createTask({ title: "New" }), "The connection broke");

    expect(result.current.tasks).toHaveLength(1);
  });

  test("a creation that took too long is not repeated, but the list is loaded again", async () => {
    const newTask = makeTask({ id: "new-task" });
    const loadAnswers = [[], [newTask]];
    const { result } = await loadHook({
      answers: { "GET /tasks": () => loadAnswers.shift(), "POST /tasks": neverAnswer },
    });

    let error = null;
    act(() => {
      result.current.createTask({ title: "New" }).catch((createError) => {
        error = createError;
      });
    });
    await passTime(15000);

    expect(error.message).toContain("may still have been saved");
    expect(getRequestBodies("POST /tasks")).toHaveLength(1);
    // The server had saved it after all.
    expect(result.current.tasks).toEqual([newTask]);
  });

  test("deleting waits for a running save and does not send later edits", async () => {
    const saveAnswer = Promise.withResolvers();
    const { result } = await loadHook({
      answers: { [SAVE_TASK]: () => saveAnswer.promise, "DELETE /tasks/task-1": {} },
    });
    act(() => result.current.saveTaskChanges("task-1", { title: "First" }));
    await passTime();
    act(() => result.current.saveTaskChanges("task-1", { title: "Second" }, 600));

    let deleting;
    act(() => {
      deleting = result.current.deleteTask("task-1");
    });
    await passTime();
    expect(getRequestBodies("DELETE /tasks/task-1")).toHaveLength(0);

    saveAnswer.resolve(makeTask({ title: "First" }));
    await act(() => deleting);
    await passTime(1000);

    expect(getRequestBodies("DELETE /tasks/task-1")).toHaveLength(1);
    expect(getRequestBodies(SAVE_TASK)).toEqual([{ title: "First" }]);
    expect(result.current.tasks).toEqual([]);
    expect(result.current.saveStatuses["task-1"]).toBe("");
  });

  test("a task that is already gone counts as deleted, without an error message", async () => {
    const saveAnswer = Promise.withResolvers();
    const loadAnswers = [[makeTask()], [], []];
    const { result } = await loadHook({
      answers: {
        "GET /tasks": () => loadAnswers.shift(),
        [SAVE_TASK]: () => saveAnswer.promise,
        "DELETE /tasks/task-1": () => apiError(404, "Task not found"),
      },
    });
    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    await passTime();

    let deleting;
    act(() => {
      deleting = result.current.deleteTask("task-1");
    });
    saveAnswer.resolve(apiError(404, "Task not found"));
    await act(() => deleting);

    expect(result.current.tasks).toEqual([]);
    expect(result.current.refusedMessage).toBe("");
  });

  test("deleting removes the task and cancels its waiting edits", async () => {
    const { result } = await loadHook({ answers: { "DELETE /tasks/task-1": {} } });
    act(() => result.current.saveTaskChanges("task-1", { title: "New" }, 600));

    await act(() => result.current.deleteTask("task-1"));
    await passTime(1000);

    expect(result.current.tasks).toEqual([]);
    expect(getRequestBodies(SAVE_TASK)).toEqual([]);
  });

  test("when deleting fails, the task stays and its waiting edits are saved", async () => {
    let savedTask = makeTask();
    const { result } = await loadHook({
      answers: {
        "GET /tasks": () => [savedTask],
        "DELETE /tasks/task-1": failToConnect,
        [SAVE_TASK]: (body) => {
          savedTask = makeTask(body);
          return savedTask;
        },
      },
    });
    act(() => result.current.saveTaskChanges("task-1", { title: "New" }, 600));

    await expectToFail(() => result.current.deleteTask("task-1"), "The connection broke");
    await passTime();

    expect(result.current.tasks[0].title).toBe("New");
    expect(getRequestBodies(SAVE_TASK)).toEqual([{ title: "New" }]);
  });
});

// ------------------------------------------------------
// RECORDS THAT ARE ALREADY GONE
// ------------------------------------------------------

describe("a record that was already deleted, for example in another tab", () => {
  const work = makeCategory();
  const subtask = makeSubtask();
  const task = makeTask({ categoryId: work.id, category: work, subtasks: [subtask] });

  const deletions = [
    ["task", "DELETE /tasks/task-1", (data) => data.deleteTask("task-1")],
    ["subtask", "DELETE /subtasks/subtask-1", (data) => data.deleteSubtask("task-1", subtask)],
    ["category", "DELETE /categories/category-1", (data) => data.deleteCategory(work.id)],
  ];

  test.each(deletions)("deleting the %s again works", async (name, requestName, runDeletion) => {
    const { result } = await loadHook({
      tasks: [task],
      categories: [work],
      answers: { [requestName]: () => apiError(404, "Not found") },
    });

    await act(() => runDeletion(result.current));

    const { tasks, categories } = result.current;
    expect(tasks).toHaveLength(name === "task" ? 0 : 1);
    if (name === "subtask") {
      expect(tasks[0].subtasks).toEqual([]);
    }
    if (name === "category") {
      expect(categories).toEqual([]);
      expect(tasks[0]).toMatchObject({ categoryId: null, category: null });
    }
  });

  test.each(deletions)(
    "a 404 page of the hosting platform does not remove the %s",
    async (name, requestName, runDeletion) => {
      const { result } = await loadHook({
        tasks: [task],
        categories: [work],
        answers: { [requestName]: () => strangeAnswer(404) },
      });

      await expectToFail(() => runDeletion(result.current), "Request failed (404)");

      expect(result.current.tasks).toEqual([task]);
      expect(result.current.categories).toEqual([work]);
    }
  );

  test("changing it shows the reason and loads the real data", async () => {
    const loadAnswers = [[task], [makeTask()]];
    const { result } = await loadHook({
      answers: {
        "GET /tasks": () => loadAnswers.shift(),
        "PATCH /subtasks/subtask-1": () => apiError(404, "Subtask not found"),
      },
    });

    await expectToFail(
      () => result.current.renameSubtask("task-1", subtask, "New"),
      "Subtask not found"
    );
    await passTime();

    expect(result.current.tasks[0].subtasks).toEqual([]);
  });
});

// ------------------------------------------------------
// SUBTASKS
// ------------------------------------------------------

describe("subtasks", () => {
  const SAVE_SUBTASK = "PATCH /subtasks/subtask-1";
  const subtask = makeSubtask();
  const tasks = [makeTask({ subtasks: [subtask] })];

  test("can be added, renamed and deleted", async () => {
    const { result } = await loadHook({
      answers: {
        "POST /tasks/task-1/subtasks": (body) => makeSubtask({ ...body, id: "subtask-1" }),
        [SAVE_SUBTASK]: (body) => makeSubtask(body),
        "DELETE /subtasks/subtask-1": {},
      },
    });

    await act(() => result.current.createSubtask("task-1", "Step"));
    const added = result.current.tasks[0].subtasks[0];
    expect(added.title).toBe("Step");

    await act(() => result.current.renameSubtask("task-1", added, "Better step"));
    expect(result.current.tasks[0].subtasks[0].title).toBe("Better step");

    await act(() => result.current.deleteSubtask("task-1", added));
    expect(result.current.tasks[0].subtasks).toEqual([]);
  });

  test("a tick appears immediately and is removed when saving fails", async () => {
    const answer = Promise.withResolvers();
    const { result } = await loadHook({ tasks, answers: { [SAVE_SUBTASK]: () => answer.promise } });

    let toggling;
    act(() => {
      toggling = result.current.toggleSubtask("task-1", subtask);
    });
    expect(result.current.tasks[0].subtasks[0].isCompleted).toBe(true);

    answer.resolve(apiError(500, "Server problem"));
    await expectToFail(() => toggling, "Something went wrong on the server");
    expect(result.current.tasks[0].subtasks[0].isCompleted).toBe(false);
  });

  test("two quick ticks are sent one after the other", async () => {
    const firstAnswer = Promise.withResolvers();
    const { result } = await loadHook({
      tasks,
      answers: {
        [SAVE_SUBTASK]: (body) => (body.isCompleted ? firstAnswer.promise : makeSubtask()),
      },
    });

    act(() => {
      result.current.toggleSubtask("task-1", subtask);
    });
    act(() => {
      result.current.toggleSubtask("task-1", result.current.tasks[0].subtasks[0]);
    });
    await passTime();
    expect(getRequestBodies(SAVE_SUBTASK)).toEqual([{ isCompleted: true }]);

    firstAnswer.resolve(makeSubtask({ isCompleted: true }));
    await passTime();
    expect(getRequestBodies(SAVE_SUBTASK)).toEqual([{ isCompleted: true }, { isCompleted: false }]);
    expect(result.current.tasks[0].subtasks[0].isCompleted).toBe(false);
  });

  // "ok" and "fails" are the answers to the ticks. The box starts empty.
  test.each([
    [["fails", "fails"], false],
    [["fails", "fails", "fails"], false],
    [["ok", "fails"], true],
    [["fails", "ok"], false],
    [["ok", "fails", "fails"], true],
  ])("quick ticks with the answers %j end with the saved state", async (answers, expected) => {
    const waitingAnswers = answers.map(() => Promise.withResolvers());
    const nextAnswers = [...waitingAnswers];
    let savedSubtask = subtask;
    const { result } = await loadHook({
      tasks,
      answers: {
        "GET /tasks": () => [makeTask({ subtasks: [savedSubtask] })],
        [SAVE_SUBTASK]: () => nextAnswers.shift().promise,
      },
    });

    for (let index = 0; index < answers.length; index += 1) {
      act(() => {
        const current = result.current.tasks[0].subtasks[0];
        result.current.toggleSubtask("task-1", current).catch(() => {});
      });
    }
    const lastChoice = result.current.tasks[0].subtasks[0].isCompleted;

    for (const [index, answer] of answers.entries()) {
      // The newest choice stays visible until its own answer arrives.
      expect(result.current.tasks[0].subtasks[0].isCompleted).toBe(lastChoice);
      if (answer === "ok") {
        // The first tick checks the box, the second one clears it, and so on.
        savedSubtask = makeSubtask({ isCompleted: index % 2 === 0 });
      }
      waitingAnswers[index].resolve(answer === "ok" ? savedSubtask : apiError(500, "Problem"));
      await passTime();
    }

    expect(result.current.tasks[0].subtasks[0].isCompleted).toBe(expected);
  });

  test("a failed subtask does not block the next one", async () => {
    const { result } = await loadHook({
      answers: {
        "POST /tasks/task-1/subtasks": (body) => {
          return body.title === "Bad" ? apiError(400, "Refused") : makeSubtask(body);
        },
      },
    });

    await expectToFail(() => result.current.createSubtask("task-1", "Bad"), "Refused");
    await act(() => result.current.createSubtask("task-1", "Good"));

    expect(result.current.tasks[0].subtasks.map((item) => item.title)).toEqual(["Good"]);
  });
});

// ------------------------------------------------------
// CATEGORIES
// ------------------------------------------------------

describe("categories", () => {
  const work = makeCategory({ name: "Work" });
  const tasks = [makeTask({ categoryId: work.id, category: work })];

  test("a new category is placed in alphabetical order", async () => {
    const home = makeCategory({ id: "category-2", name: "Home" });
    const { result } = await loadHook({
      categories: [work],
      answers: { "POST /categories": home },
    });

    await act(() => result.current.createCategory({ name: "Home" }));

    expect(result.current.categories).toEqual([home, work]);
  });

  test("the order stays alphabetical after renaming", async () => {
    const home = makeCategory({ id: "category-2", name: "Home" });
    const admin = { ...work, name: "Admin" };
    const { result } = await loadHook({
      categories: [home, work],
      answers: { "PATCH /categories/category-1": admin },
    });

    await act(() => result.current.updateCategory(work.id, { name: "Admin" }));

    expect(result.current.categories).toEqual([admin, home]);
  });

  test("a new category appears on a task before the server has saved the task", async () => {
    const { result } = await loadHook({
      answers: { "POST /categories": work, [SAVE_TASK]: failToConnect },
    });
    // App.jsx uses both functions from the same render, so this test does too.
    const { createCategory, saveTaskChanges } = result.current;

    await act(() => createCategory({ name: "Work" }));
    setOnline(false);
    act(() => saveTaskChanges("task-1", { categoryId: work.id }));
    expect(result.current.tasks[0].category).toEqual(work);

    // It also stays when saving the task fails.
    await passTime();
    expect(result.current.tasks[0].category).toEqual(work);
  });

  test("a refused edit does not bring back the old name of a category", async () => {
    const office = { ...work, name: "Office" };
    const loadAnswers = [() => tasks, failToConnect];
    const { result } = await loadHook({
      categories: [work],
      answers: {
        "GET /tasks": () => loadAnswers.shift()(),
        "PATCH /categories/category-1": office,
        [SAVE_TASK]: () => apiError(400, "Refused"),
      },
    });

    await act(() => result.current.updateCategory(work.id, { name: "Office" }));
    act(() => result.current.saveTaskChanges("task-1", { title: "Bad" }));
    await passTime();

    expect(result.current.tasks[0].category).toEqual(office);
  });

  test("a renamed category also changes on its tasks", async () => {
    const office = { ...work, name: "Office" };
    const { result } = await loadHook({
      tasks,
      categories: [work],
      answers: { "PATCH /categories/category-1": office },
    });

    await act(() => result.current.updateCategory(work.id, { name: "Office" }));

    expect(result.current.categories).toEqual([office]);
    expect(result.current.tasks[0].category).toEqual(office);
  });

  test("deleting a category keeps its tasks", async () => {
    const { result } = await loadHook({
      tasks,
      categories: [work],
      answers: { "DELETE /categories/category-1": {} },
    });

    await act(() => result.current.deleteCategory(work.id));

    expect(result.current.categories).toEqual([]);
    expect(result.current.tasks[0]).toMatchObject({ categoryId: null, category: null });
  });

  describe("deleting one that waiting edits still use", () => {
    const home = makeCategory({ id: "category-2", name: "Home" });
    const DELETE_WORK = "DELETE /categories/category-1";

    // Like the real backend: a category that does not exist is refused together with
    // all other fields of the same request.
    function saveOrRefuse(task) {
      return (body) => {
        if (body.categoryId === work.id) {
          return apiError(400, "Category not found");
        }
        const category = body.categoryId === home.id ? home : null;
        return { ...task, category, ...body };
      };
    }

    test("keeps the other fields of several offline edits", async () => {
      const first = makeTask({ id: "task-1", title: "First" });
      const second = makeTask({ id: "task-2", title: "Second" });
      const { result } = await loadHook({
        tasks: [first, second],
        categories: [home, work],
        answers: { [SAVE_TASK]: failToConnect, "PATCH /tasks/task-2": failToConnect },
      });
      const edit = {
        title: "New",
        description: "Long text",
        priority: "HIGH",
        dueDate: "2026-12-25T18:29:00.000Z",
      };
      act(() => {
        result.current.saveTaskChanges("task-1", { ...edit, categoryId: work.id });
        result.current.saveTaskChanges("task-2", { status: "IN_PROGRESS", categoryId: work.id });
      });
      await passTime();

      // The connection is back.
      mockApi({
        [SAVE_TASK]: saveOrRefuse(first),
        "PATCH /tasks/task-2": saveOrRefuse(second),
        [DELETE_WORK]: {},
      });
      await act(() => result.current.deleteCategory(work.id));
      expect(result.current.tasks[0]).toMatchObject({ ...edit, categoryId: null, category: null });

      act(() => result.current.retryFailedSaves());
      await passTime();

      expect(getRequestBodies(SAVE_TASK).at(-1)).toEqual(edit);
      expect(getRequestBodies("PATCH /tasks/task-2").at(-1)).toEqual({ status: "IN_PROGRESS" });
      expect(result.current.tasks[0]).toMatchObject({ ...edit, categoryId: null });
      expect(result.current.tasks[1]).toMatchObject({ status: "IN_PROGRESS", categoryId: null });
      expect(result.current.saveStatuses).toEqual({ "task-1": "saved", "task-2": "saved" });
      expect(result.current.refusedMessage).toBe("");
    });

    test("leaves nothing to save when only the category was changed", async () => {
      const { result } = await loadHook({
        tasks: [makeTask({ categoryId: home.id, category: home })],
        categories: [home, work],
        answers: { [SAVE_TASK]: failToConnect, [DELETE_WORK]: {} },
      });
      act(() => result.current.saveTaskChanges("task-1", { categoryId: work.id }));
      await passTime();

      await act(() => result.current.deleteCategory(work.id));
      act(() => result.current.retryFailedSaves());
      await passTime(1000);

      // The screen shows what the server has: the task never left "Home".
      expect(result.current.tasks[0].category).toEqual(home);
      expect(result.current.saveStatuses["task-1"]).toBe("");
      expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);
    });

    test("does not touch a waiting edit that uses another category", async () => {
      const { result } = await loadHook({
        categories: [home, work],
        answers: { [SAVE_TASK]: failToConnect, [DELETE_WORK]: {} },
      });
      act(() => result.current.saveTaskChanges("task-1", { categoryId: work.id }));
      await passTime();
      act(() => result.current.saveTaskChanges("task-1", { categoryId: home.id }));
      await passTime();

      await act(() => result.current.deleteCategory(work.id));
      mockApi({ [SAVE_TASK]: saveOrRefuse(makeTask()) });
      act(() => result.current.retryFailedSaves());
      await passTime();

      expect(getRequestBodies(SAVE_TASK).at(-1)).toEqual({ categoryId: home.id });
      expect(result.current.tasks[0].category).toEqual(home);
    });

    test("changes nothing when the deletion fails", async () => {
      const { result } = await loadHook({
        categories: [home, work],
        answers: { [SAVE_TASK]: failToConnect, [DELETE_WORK]: failToConnect },
      });
      const edit = { description: "Long text", categoryId: work.id };
      act(() => result.current.saveTaskChanges("task-1", edit));
      await passTime();

      await expectToFail(() => result.current.deleteCategory(work.id), "The connection broke");

      expect(result.current.categories).toEqual([home, work]);
      expect(result.current.tasks[0]).toMatchObject({ ...edit, category: work });
      mockApi({ [SAVE_TASK]: (body) => makeTask({ ...body, category: work }) });
      act(() => result.current.retryFailedSaves());
      await passTime();
      expect(getRequestBodies(SAVE_TASK).at(-1)).toEqual(edit);
    });

    // The save was sent before the deletion, and both answers are still missing.
    async function startSaveAndDeletion(changes) {
      const saveAnswer = Promise.withResolvers();
      const deleteAnswer = Promise.withResolvers();
      const saveAnswers = [() => saveAnswer.promise];
      const { result } = await loadHook({
        categories: [home, work],
        answers: {
          [SAVE_TASK]: (body) => (saveAnswers.shift() || saveOrRefuse(makeTask()))(body),
          [DELETE_WORK]: () => deleteAnswer.promise,
        },
      });
      act(() => result.current.saveTaskChanges("task-1", changes));
      await passTime();
      let deleting;
      act(() => {
        deleting = result.current.deleteCategory(work.id);
        // Tests that let the deletion fail check the error themselves.
        deleting.catch(() => {});
      });
      await passTime();
      return { result, saveAnswer, deleteAnswer, deleting };
    }

    test.each(["save", "deletion"])(
      "a refused save on its way keeps the other fields (%s answers first)",
      async (firstAnswer) => {
        const { result, saveAnswer, deleteAnswer } = await startSaveAndDeletion({
          description: "Long text",
          categoryId: work.id,
        });

        const steps = [
          () => saveAnswer.resolve(apiError(400, "Category not found")),
          () => deleteAnswer.resolve({}),
        ];
        if (firstAnswer === "deletion") {
          steps.reverse();
        }
        for (const step of steps) {
          step();
          await passTime();
        }

        expect(getRequestBodies(SAVE_TASK)).toEqual([
          { description: "Long text", categoryId: work.id },
          { description: "Long text" },
        ]);
        expect(result.current.tasks[0]).toMatchObject({
          description: "Long text",
          categoryId: null,
        });
        expect(result.current.saveStatuses["task-1"]).toBe("saved");
        expect(result.current.refusedMessage).toBe("");
      }
    );

    test("a refused save that only changed the category ends quietly", async () => {
      const { result, saveAnswer, deleteAnswer } = await startSaveAndDeletion({
        categoryId: work.id,
      });

      deleteAnswer.resolve({});
      saveAnswer.resolve(apiError(400, "Category not found"));
      await passTime();

      expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);
      expect(result.current.tasks[0].categoryId).toBeNull();
      expect(result.current.saveStatuses["task-1"]).toBe("");
      expect(result.current.refusedMessage).toBe("");
    });

    test("a late answer does not bring the deleted category back", async () => {
      const { result, saveAnswer, deleteAnswer } = await startSaveAndDeletion({
        title: "New",
        categoryId: work.id,
      });

      deleteAnswer.resolve({});
      await passTime();
      saveAnswer.resolve(makeTask({ title: "New", categoryId: work.id, category: work }));
      await passTime();

      expect(result.current.tasks[0]).toMatchObject({
        title: "New",
        categoryId: null,
        category: null,
      });
    });

    test("a newer choice made during the save wins", async () => {
      const { result, saveAnswer, deleteAnswer } = await startSaveAndDeletion({
        description: "Long text",
        categoryId: work.id,
      });

      act(() => result.current.saveTaskChanges("task-1", { categoryId: home.id }));
      deleteAnswer.resolve({});
      saveAnswer.resolve(apiError(400, "Category not found"));
      await passTime();

      expect(getRequestBodies(SAVE_TASK).at(-1)).toEqual({
        description: "Long text",
        categoryId: home.id,
      });
      expect(result.current.tasks[0].category).toEqual(home);
    });

    test("a refused save is still undone when the deletion fails", async () => {
      const { result, saveAnswer, deleteAnswer } = await startSaveAndDeletion({
        title: "Bad",
        categoryId: work.id,
      });

      saveAnswer.resolve(apiError(400, "Validation failed", ["title is wrong"]));
      deleteAnswer.resolve(apiError(500, "Something went wrong on the server"));
      await passTime();

      expect(result.current.tasks[0].title).toBe("Example task");
      expect(result.current.refusedMessage).toBe("title is wrong");
      expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);
    });

    test("a deletion without an answer does not spoil the next Retry", async () => {
      const categoryAnswers = [[home, work], [home]];
      const { result } = await loadHook({
        answers: {
          "GET /categories": () => categoryAnswers.shift(),
          [SAVE_TASK]: failToConnect,
          [DELETE_WORK]: neverAnswer,
        },
      });
      act(() => {
        result.current.saveTaskChanges("task-1", { title: "New", categoryId: work.id });
      });
      await passTime();
      act(() => {
        result.current.deleteCategory(work.id).catch(() => {});
      });
      await passTime(15000);
      // The list was loaded again and no longer contains the category.
      expect(result.current.categories).toEqual([home]);

      mockApi({ [SAVE_TASK]: saveOrRefuse(makeTask()) });
      act(() => result.current.retryFailedSaves());
      await passTime();

      expect(getRequestBodies(SAVE_TASK).at(-1)).toEqual({ title: "New" });
      expect(result.current.saveStatuses["task-1"]).toBe("saved");
    });
  });

  describe("a category that was deleted on another device", () => {
    const home = makeCategory({ id: "category-2", name: "Home" });
    const edit = { description: "Long text", categoryId: work.id };

    // The backend no longer has "Work". The page doesn't know that yet.
    function refuseWork(message = "Category not found") {
      return (body) => {
        if (body.categoryId === work.id) {
          return apiError(400, message);
        }
        return makeTask({ ...body, category: body.categoryId === home.id ? home : null });
      };
    }

    test("the other fields are saved after signing in again", async () => {
      const categoryAnswers = [[home, work], [home], [home]];
      mockApi({
        "GET /tasks": [makeTask()],
        "GET /categories": () => categoryAnswers.shift(),
        [SAVE_TASK]: () => apiError(401, "Please sign in"),
      });
      const { result, rerender } = renderHook(({ count }) => useTaskData(count), {
        initialProps: { count: 1 },
      });
      await passTime();
      act(() => result.current.saveTaskChanges("task-1", edit));
      await passTime();

      mockApi({
        "GET /tasks": () => [makeTask({ description: "Long text" })],
        "GET /categories": [home],
        [SAVE_TASK]: refuseWork(),
      });
      rerender({ count: 2 });
      await passTime();

      expect(getRequestBodies(SAVE_TASK).slice(1)).toEqual([edit, { description: "Long text" }]);
      expect(result.current.tasks[0]).toMatchObject({ description: "Long text", categoryId: null });
      expect(result.current.saveStatuses["task-1"]).toBe("saved");
      expect(result.current.refusalCounts["task-1"]).toBeUndefined();
      // The user chose this category, so they learn why it is not used.
      expect(result.current.refusedMessage).toBe("Category not found");
      expect(result.current.categories).toEqual([home]);
    });

    test.each(["Category not found", "A related record does not exist"])(
      "Retry saves the other fields and loads the categories again (%s)",
      async (message) => {
        const categoryAnswers = [[home, work], [home], [home]];
        const { result } = await loadHook({
          answers: { "GET /categories": () => categoryAnswers.shift(), [SAVE_TASK]: failToConnect },
        });
        act(() => result.current.saveTaskChanges("task-1", edit));
        await passTime();

        mockApi({
          "GET /tasks": [makeTask({ description: "Long text" })],
          "GET /categories": () => categoryAnswers.shift(),
          [SAVE_TASK]: refuseWork(message),
        });
        act(() => result.current.retryFailedSaves());
        await passTime();

        expect(getRequestBodies(SAVE_TASK).at(-1)).toEqual({ description: "Long text" });
        expect(result.current.tasks[0].description).toBe("Long text");
        expect(result.current.categories).toEqual([home]);
      }
    );

    test("newer edits made during the save win", async () => {
      const firstAnswer = Promise.withResolvers();
      const saveAnswers = [() => firstAnswer.promise];
      const { result } = await loadHook({
        categories: [home, work],
        answers: { [SAVE_TASK]: (body) => (saveAnswers.shift() || refuseWork())(body) },
      });
      act(() => result.current.saveTaskChanges("task-1", { ...edit, title: "Kept" }));
      await passTime();
      const newerEdit = { description: "Longer text", categoryId: home.id };
      act(() => result.current.saveTaskChanges("task-1", newerEdit));

      firstAnswer.resolve(apiError(400, "Category not found"));
      await passTime();

      expect(getRequestBodies(SAVE_TASK).at(-1)).toEqual({ title: "Kept", ...newerEdit });
    });

    test("a change of only the category is undone and explained", async () => {
      const { result } = await loadHook({
        categories: [home, work],
        answers: { [SAVE_TASK]: refuseWork() },
      });
      act(() => result.current.saveTaskChanges("task-1", { categoryId: work.id }));
      await passTime();

      expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);
      expect(result.current.tasks[0]).toMatchObject({ categoryId: null, category: null });
      expect(result.current.refusedMessage).toBe("Category not found");
      expect(result.current.hasUnsavedWork).toBe(false);
    });
  });

  test("deleting a category never hides text that is on its way to the server", async () => {
    const saveAnswer = Promise.withResolvers();
    const { result } = await loadHook({
      tasks: [makeTask({ description: "Old text" })],
      categories: [work],
      answers: {
        [SAVE_TASK]: () => saveAnswer.promise,
        "DELETE /categories/category-1": {},
      },
    });
    act(() => result.current.saveTaskChanges("task-1", { description: "New text" }));
    await passTime();
    act(() => result.current.saveTaskChanges("task-1", { categoryId: work.id }, 600));

    await act(() => result.current.deleteCategory(work.id));

    expect(result.current.tasks[0]).toMatchObject({ description: "New text", categoryId: null });
  });

  test("a failed change throws and keeps the old category", async () => {
    const { result } = await loadHook({
      tasks,
      categories: [work],
      answers: { "PATCH /categories/category-1": () => apiError(409, "Name already exists") },
    });

    await expectToFail(
      () => result.current.updateCategory(work.id, { name: "Home" }),
      "Name already exists"
    );

    expect(result.current.categories).toEqual([work]);
  });
});

test("Retry handles a task and its category removed elsewhere after an uncertain write", async () => {
  const work = makeCategory();
  let deleted = false;
  const { result } = await loadHook({
    answers: {
      "GET /tasks": () => (deleted ? [] : [makeTask()]),
      "GET /categories": () => (deleted ? [] : [work]),
      [SAVE_TASK]: () => {
        if (deleted) {
          return apiError(404, "Task not found");
        }
        deleted = true;
        return failToConnect();
      },
    },
  });
  act(() =>
    result.current.saveTaskChanges("task-1", { categoryId: work.id, description: "Long text" })
  );
  await passTime();
  expect(result.current.tasks).toEqual([]);
  expect(result.current.hasUnsavedWork).toBe(true);
  act(() => result.current.retryFailedSaves());
  await passTime();
  expect(result.current.hasUnsavedWork).toBe(false);
  expect(result.current.refusedMessage).toBe("Task not found");
});
