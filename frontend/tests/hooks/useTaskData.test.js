import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useTaskData } from "../../src/hooks/useTaskData.js";
import { apiError, failToConnect, getRequestBodies, mockApi } from "../helpers/mockApi.js";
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

// Runs a function of the hook that is expected to fail.
async function expectToFail(action, message) {
  await act(async () => {
    await expect(action()).rejects.toThrow(message);
  });
}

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
    function isWarningShown() {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }
    const { result } = await loadHook({ answers: { [SAVE_TASK]: failToConnect } });
    expect(isWarningShown()).toBe(false);

    act(() => result.current.saveTaskChanges("task-1", { title: "New" }));
    await passTime();
    expect(isWarningShown()).toBe(true);

    mockApi({ [SAVE_TASK]: (body) => makeTask(body) });
    act(() => result.current.retryFailedSaves());
    await passTime();
    expect(isWarningShown()).toBe(false);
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

    await expectToFail(() => result.current.createTask({ title: "New" }), "Can't reach the server");

    expect(result.current.tasks).toHaveLength(1);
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
    const { result } = await loadHook({
      answers: { "DELETE /tasks/task-1": failToConnect, [SAVE_TASK]: (body) => makeTask(body) },
    });
    act(() => result.current.saveTaskChanges("task-1", { title: "New" }, 600));

    await expectToFail(() => result.current.deleteTask("task-1"), "Can't reach the server");
    await passTime();

    expect(result.current.tasks[0].title).toBe("New");
    expect(getRequestBodies(SAVE_TASK)).toEqual([{ title: "New" }]);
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
    await expectToFail(() => toggling, "Server problem");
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
    const { result } = await loadHook({ categories: [work], answers: { "POST /categories": home } });

    await act(() => result.current.createCategory({ name: "Home" }));

    expect(result.current.categories).toEqual([home, work]);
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
