// A half-deleted task name must never replace the real one.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../../src/App.jsx";
import { apiError, failToConnect, getRequestBodies, mockApi } from "../helpers/mockApi.js";
import { TEST_USER, makeTask } from "../helpers/testData.js";

const SAVE_TASK = "PATCH /tasks/task-1";
const milk = makeTask({ title: "Buy milk" });
const plants = makeTask({ id: "task-2", title: "Water plants" });

// Timers are fake, so we decide exactly how long the user waits between two keys.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

async function passTime(milliseconds = 10) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
}

function openTask(title) {
  fireEvent.click(screen.getByText(title));
}

function getNameField() {
  return screen.getByLabelText("Task name");
}

function typeName(value) {
  fireEvent.change(getNameField(), { target: { value } });
}

// Presses Backspace until the text is "end". pause is the time after each key.
async function eraseUntil(end, pause = 0) {
  while (getNameField().value !== end) {
    typeName(getNameField().value.slice(0, -1));
    if (pause > 0) {
      await passTime(pause);
    }
  }
}

// Shows the app with two tasks and opens "Buy milk".
async function openMilk(answers = {}) {
  let savedTask = milk;
  mockApi({
    "GET /tasks": () => [savedTask, plants],
    "GET /categories": [],
    [SAVE_TASK]: (changes) => {
      savedTask = { ...savedTask, ...changes };
      return savedTask;
    },
    ...answers,
  });
  render(<App user={TEST_USER} />);
  await passTime();
  openTask("Buy milk");
}

function getSavedTitles() {
  return getRequestBodies(SAVE_TASK).map((body) => body.title);
}

describe("erasing the whole name", () => {
  test("letter by letter sends nothing, and the name returns when leaving the field", async () => {
    await openMilk();

    await eraseUntil("");
    expect(screen.getByRole("alert")).toHaveTextContent("A task needs a name.");
    fireEvent.blur(getNameField());
    await passTime(2000);

    expect(getNameField()).toHaveValue("Buy milk");
    expect(getRequestBodies(SAVE_TASK)).toEqual([]);
    expect(screen.queryByText("Saving…")).not.toBeInTheDocument();
  });

  test("at once sends nothing", async () => {
    await openMilk();

    typeName("");
    fireEvent.blur(getNameField());
    await passTime(2000);

    expect(getNameField()).toHaveValue("Buy milk");
    expect(getRequestBodies(SAVE_TASK)).toEqual([]);
  });

  test("spaces alone are not a name", async () => {
    await openMilk();

    await eraseUntil("B");
    typeName("   ");
    fireEvent.blur(getNameField());
    await passTime(2000);

    expect(getNameField()).toHaveValue("Buy milk");
    expect(getRequestBodies(SAVE_TASK)).toEqual([]);
  });

  test("so slowly that parts were saved brings the full name back to the server", async () => {
    await openMilk();

    await eraseUntil("", 700);
    fireEvent.blur(getNameField());
    await passTime(2000);

    // "Buy" and "Buy " are the same name.
    expect(getSavedTitles().at(-1)).toBe("Buy milk");
    expect(getSavedTitles().filter((title) => title === "Buy milk")).toHaveLength(1);
    expect(getNameField()).toHaveValue("Buy milk");
  });

  test("is also safe when the details are closed without leaving the field", async () => {
    await openMilk();

    await eraseUntil("");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    openTask("Water plants");
    await passTime(2000);

    expect(getNameField()).toHaveValue("Water plants");
    expect(screen.getByText("Buy milk")).toBeInTheDocument();
    // Nothing was sent for either task.
    expect(getRequestBodies(SAVE_TASK)).toEqual([]);
    expect(getRequestBodies("PATCH /tasks/task-2")).toEqual([]);
  });

  test("keeps other changes that are still waiting", async () => {
    await openMilk();

    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Two bottles" } });
    await eraseUntil("");
    await passTime(2000);

    expect(getRequestBodies(SAVE_TASK)).toEqual([{ description: "Two bottles" }]);
  });
});

describe("a new name", () => {
  test("typed right after erasing the old one is saved once", async () => {
    await openMilk();

    await eraseUntil("");
    for (const text of ["G", "Gy", "Gym"]) {
      typeName(text);
    }
    fireEvent.blur(getNameField());
    await passTime(2000);

    expect(getSavedTitles()).toEqual(["Gym"]);
    expect(getNameField()).toHaveValue("Gym");
  });

  test("that was saved is the one that returns, not the older name", async () => {
    await openMilk();
    typeName("Buy milk and bread");
    await passTime(2000);
    expect(getSavedTitles()).toEqual(["Buy milk and bread"]);

    await eraseUntil("");
    fireEvent.blur(getNameField());
    await passTime(2000);

    expect(getNameField()).toHaveValue("Buy milk and bread");
    expect(getSavedTitles()).toEqual(["Buy milk and bread"]);
  });

  test("typed by accident and removed again does not replace the old name", async () => {
    await openMilk();

    // The whole text was selected, and one key replaced it.
    typeName("x");
    typeName("");
    fireEvent.blur(getNameField());
    await passTime(2000);

    expect(getNameField()).toHaveValue("Buy milk");
    expect(getRequestBodies(SAVE_TASK)).toEqual([]);
  });

  test("is the start of the next edit after leaving the field", async () => {
    await openMilk();
    await eraseUntil("Buy");
    fireEvent.blur(getNameField());
    await passTime(2000);

    await eraseUntil("");
    fireEvent.blur(getNameField());
    await passTime(2000);

    expect(getNameField()).toHaveValue("Buy");
    expect(getSavedTitles()).toEqual(["Buy"]);
  });
});

describe("while a part of the name is already on its way", () => {
  // Erases to "Buy", waits until that is sent, and erases the rest before the answer arrives.
  async function eraseDuringSave() {
    const firstAnswer = Promise.withResolvers();
    const answers = [() => firstAnswer.promise];
    await openMilk({
      [SAVE_TASK]: (changes) => {
        const nextAnswer = answers.shift();
        return nextAnswer ? nextAnswer() : { ...milk, ...changes };
      },
    });
    await eraseUntil("Buy");
    await passTime(600);
    expect(getSavedTitles()).toEqual(["Buy"]);
    await eraseUntil("");
    return { firstAnswer, answers };
  }

  test("the full name is saved after it", async () => {
    const { firstAnswer } = await eraseDuringSave();

    firstAnswer.resolve({ ...milk, title: "Buy" });
    fireEvent.blur(getNameField());
    await passTime(2000);

    expect(getSavedTitles()).toEqual(["Buy", "Buy milk"]);
    expect(getNameField()).toHaveValue("Buy milk");
  });

  test("the full name also wins when the server refuses the part", async () => {
    const { firstAnswer } = await eraseDuringSave();

    firstAnswer.resolve(apiError(400, "Validation failed", ["title is wrong"]));
    await passTime(2000);

    expect(getSavedTitles().at(-1)).toBe("Buy milk");
    expect(getNameField()).toHaveValue("Buy milk");
  });

  test("only the full name is kept for Retry when the connection breaks", async () => {
    const { firstAnswer, answers } = await eraseDuringSave();
    answers.push(failToConnect);

    firstAnswer.reject(new TypeError("Failed to fetch"));
    fireEvent.blur(getNameField());
    await passTime(2000);
    expect(getNameField()).toHaveValue("Buy milk");

    const details = screen.getByRole("dialog", { name: "Task details" });
    fireEvent.click(within(details).getByRole("button", { name: "Retry" }));
    await passTime();

    // The server may have saved "Buy", so the full name has to be sent.
    expect(getSavedTitles()).toEqual(["Buy", "Buy milk", "Buy milk"]);
    expect(within(details).getByText("Saved")).toBeInTheDocument();
  });

  test("a newer name wins", async () => {
    const { firstAnswer } = await eraseDuringSave();

    typeName("Gym");
    firstAnswer.resolve({ ...milk, title: "Buy" });
    await passTime(2000);

    expect(getSavedTitles().at(-1)).toBe("Gym");
    expect(getSavedTitles()).not.toContain("Buy milk");
    expect(getNameField()).toHaveValue("Gym");
  });
});
