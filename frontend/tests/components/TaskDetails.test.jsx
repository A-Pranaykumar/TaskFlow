import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TaskDetails from "../../src/components/TaskDetails.jsx";
import { makeCategory, makeTask } from "../helpers/testData.js";

const NOW = new Date("2026-12-25T12:00:00+05:30");
// Text and dates are saved 600 milliseconds after the last change.
const TYPING_DELAY = 600;

const work = makeCategory({ id: "work", name: "Work" });
const home = makeCategory({ id: "home", name: "Home" });

function renderDetails({ task = makeTask(), ...props } = {}) {
  const functions = {
    onSave: vi.fn(),
    onToggleComplete: vi.fn(),
    onDelete: vi.fn(),
    onCreateCategory: vi.fn(),
    onEditCategory: vi.fn(),
  };
  render(
    <TaskDetails
      task={task}
      categories={[home, work]}
      now={NOW}
      errorMessage=""
      subtaskActions={{}}
      {...functions}
      {...props}
    />
  );
  return { user: userEvent.setup(), ...functions };
}

function changeField(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

test("shows everything about the task", () => {
  renderDetails({
    task: makeTask({
      title: "Call mum",
      description: "About Christmas",
      status: "IN_PROGRESS",
      priority: "HIGH",
      dueDate: "2026-12-26T17:30:00+05:30",
      categoryId: "work",
      category: work,
    }),
  });

  expect(screen.getByLabelText("Task name")).toHaveValue("Call mum");
  expect(screen.getByLabelText("Description")).toHaveValue("About Christmas");
  expect(screen.getByLabelText("Status")).toHaveValue("IN_PROGRESS");
  expect(screen.getByLabelText("Priority")).toHaveValue("HIGH");
  expect(screen.getByLabelText("Due date")).toHaveValue("2026-12-26");
  expect(screen.getByLabelText("Time")).toHaveValue("17:30");
  expect(screen.getByLabelText("Category")).toHaveValue("work");
});

describe("the name", () => {
  test("is saved without extra spaces", async () => {
    const { user, onSave } = renderDetails({ task: makeTask({ title: "Buy" }) });

    await user.type(screen.getByLabelText("Task name"), " milk ");

    expect(onSave).toHaveBeenLastCalledWith({ title: "Buy milk" }, TYPING_DELAY);
  });

  test("can't be empty, and the old name returns when leaving the field", async () => {
    const { user, onSave } = renderDetails({ task: makeTask({ title: "Buy milk" }) });
    const nameField = screen.getByLabelText("Task name");

    await user.clear(nameField);
    expect(screen.getByRole("alert")).toHaveTextContent("A task needs a name.");
    expect(onSave).not.toHaveBeenCalled();

    await user.tab();
    expect(nameField).toHaveValue("Buy milk");
  });

  test("always stays on one line", async () => {
    const { user, onSave } = renderDetails({ task: makeTask({ title: "Buy milk" }) });

    await user.type(screen.getByLabelText("Task name"), "{Enter}");
    expect(onSave).not.toHaveBeenCalled();

    changeField("Task name", "Buy milk\nand bread");
    expect(onSave).toHaveBeenLastCalledWith({ title: "Buy milk and bread" }, TYPING_DELAY);
  });
});

test("an empty description is saved as null", async () => {
  const { user, onSave } = renderDetails({ task: makeTask({ description: "Old" }) });

  await user.clear(screen.getByLabelText("Description"));

  expect(onSave).toHaveBeenLastCalledWith({ description: null }, TYPING_DELAY);
});

describe("the due date", () => {
  test("keeps its time when only the day changes", () => {
    const { onSave } = renderDetails({ task: makeTask({ dueDate: "2026-12-26T17:30:00+05:30" }) });

    changeField("Due date", "2026-12-28");

    expect(onSave).toHaveBeenCalledWith({ dueDate: "2026-12-28T12:00:00.000Z" }, TYPING_DELAY);
  });

  test("can be removed", () => {
    const { onSave } = renderDetails({ task: makeTask({ dueDate: "2026-12-26T17:30:00+05:30" }) });

    changeField("Due date", "");

    expect(onSave).toHaveBeenCalledWith({ dueDate: null }, TYPING_DELAY);
    expect(screen.getByLabelText("Time")).toHaveValue("");
  });

  test("is today when only a time is chosen", () => {
    const { onSave } = renderDetails();

    changeField("Time", "17:30");

    expect(onSave).toHaveBeenCalledWith({ dueDate: "2026-12-25T12:00:00.000Z" }, TYPING_DELAY);
    expect(screen.getByLabelText("Due date")).toHaveValue("2026-12-25");
  });

  test("does not show 23:59 when no time was chosen", () => {
    renderDetails({ task: makeTask({ dueDate: "2026-12-26T23:59:00+05:30" }) });

    expect(screen.getByLabelText("Time")).toHaveValue("");
  });

  test("an unfinished year is not saved, and the real date returns", () => {
    const { onSave } = renderDetails({ task: makeTask({ dueDate: "2026-12-26T17:30:00+05:30" }) });

    changeField("Due date", "0002-12-26");
    fireEvent.blur(screen.getByLabelText("Due date"));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Due date")).toHaveValue("2026-12-26");
  });
});

describe("choices are saved immediately", () => {
  test.each([
    ["Status", "COMPLETED", { status: "COMPLETED" }],
    ["Priority", "URGENT", { priority: "URGENT" }],
    ["Category", "home", { categoryId: "home" }],
    ["Category", "", { categoryId: null }],
  ])("%s: %s", async (label, value, expectedChange) => {
    const task = makeTask({ categoryId: "work", category: work });
    const { user, onSave } = renderDetails({ task });

    await user.selectOptions(screen.getByLabelText(label), value);

    expect(onSave).toHaveBeenCalledExactlyOnceWith(expectedChange);
  });
});

describe("buttons", () => {
  test("open the category windows", async () => {
    const task = makeTask({ categoryId: "work", category: work });
    const { user, onEditCategory, onCreateCategory } = renderDetails({ task });

    await user.click(screen.getByRole("button", { name: "Edit category Work" }));
    expect(onEditCategory).toHaveBeenCalledWith(work);

    await user.click(screen.getByRole("button", { name: "New category" }));
    expect(onCreateCategory).toHaveBeenCalledOnce();
  });

  test("delete and complete the task", async () => {
    const { user, onDelete, onToggleComplete } = renderDetails();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Complete" }));

    expect(onDelete).toHaveBeenCalledOnce();
    expect(onToggleComplete).toHaveBeenCalledOnce();
  });

  test("a completed task can be reopened", () => {
    renderDetails({ task: makeTask({ status: "COMPLETED" }) });

    expect(screen.getByRole("button", { name: "Reopen" })).toBeInTheDocument();
  });
});

// The list was loaded again, or an answer contained a change from another device.
describe("a newer version from another device", () => {
  const original = makeTask({
    title: "Buy milk",
    description: "One bottle",
    dueDate: "2026-12-26T12:00:00.000Z",
  });

  // Works like the real app: every edit immediately becomes part of the task.
  // receive() acts as if the server sent other values.
  function renderLiveDetails(task = original) {
    let receive;
    const onSave = vi.fn();
    function LiveDetails() {
      const [currentTask, setCurrentTask] = useState(task);
      function change(changes) {
        setCurrentTask((current) => ({ ...current, ...changes }));
      }
      receive = (changes) => act(() => change(changes));
      return (
        <TaskDetails
          task={currentTask}
          categories={[]}
          now={NOW}
          errorMessage=""
          subtaskActions={{}}
          onSave={(changes, delay) => {
            onSave(changes, delay);
            change(changes);
          }}
          onRestoreTitle={(title) => change({ title })}
        />
      );
    }
    render(<LiveDetails />);
    return { user: userEvent.setup(), onSave, receive: (changes) => receive(changes) };
  }

  test("appears in all fields, and the next edit continues with it", async () => {
    const { user, onSave, receive } = renderLiveDetails();

    receive({
      title: "Buy oat milk",
      description: "Two bottles",
      dueDate: "2026-12-28T03:30:00.000Z",
    });

    expect(screen.getByLabelText("Task name")).toHaveValue("Buy oat milk");
    expect(screen.getByLabelText("Description")).toHaveValue("Two bottles");
    expect(screen.getByLabelText("Due date")).toHaveValue("2026-12-28");
    expect(screen.getByLabelText("Time")).toHaveValue("09:00");

    await user.type(screen.getByLabelText("Description"), "!");
    expect(onSave).toHaveBeenLastCalledWith({ description: "Two bottles!" }, TYPING_DELAY);
  });

  test("only changes the fields that are different", async () => {
    const { user, receive } = renderLiveDetails();
    // The space at the end is not saved, but must not disappear while typing.
    await user.type(screen.getByLabelText("Description"), " and ");

    receive({ title: "Buy oat milk" });

    expect(screen.getByLabelText("Task name")).toHaveValue("Buy oat milk");
    expect(screen.getByLabelText("Description")).toHaveValue("One bottle and ");
  });

  test("also removes a description and a date", () => {
    const { receive } = renderLiveDetails();

    receive({ description: null, dueDate: null });

    expect(screen.getByLabelText("Description")).toHaveValue("");
    expect(screen.getByLabelText("Due date")).toHaveValue("");
    expect(screen.getByLabelText("Time")).toHaveValue("");
  });

  test("does not fill a name field that the user has just emptied", async () => {
    const { user, onSave, receive } = renderLiveDetails();
    const nameField = screen.getByLabelText("Task name");
    await user.clear(nameField);

    receive({ title: "Buy oat milk" });
    expect(nameField).toHaveValue("");

    // The newest name returns, not the one from before.
    await user.tab();
    expect(nameField).toHaveValue("Buy oat milk");
    expect(onSave).not.toHaveBeenCalled();
  });

  test("is the name that returns after erasing everything", async () => {
    const { user, receive } = renderLiveDetails();
    const nameField = screen.getByLabelText("Task name");
    // The user is in the middle of erasing when the new name arrives.
    await user.type(nameField, "{Backspace}");
    receive({ title: "Buy oat milk" });

    await user.type(nameField, "{Backspace}");
    await user.clear(nameField);
    await user.tab();

    expect(nameField).toHaveValue("Buy oat milk");
  });

  test("does not replace a date that is still being typed", () => {
    const { receive } = renderLiveDetails();
    changeField("Due date", "0002-12-30");

    receive({ dueDate: "2026-12-28T03:30:00.000Z" });
    expect(screen.getByLabelText("Due date")).toHaveValue("0002-12-30");

    // An unfinished date is never saved, so leaving the field shows the newest one.
    fireEvent.blur(screen.getByLabelText("Due date"));
    expect(screen.getByLabelText("Due date")).toHaveValue("2026-12-28");
    expect(screen.getByLabelText("Time")).toHaveValue("09:00");
  });

  test("is not confused with the user's own choice of 23:59", () => {
    renderLiveDetails();

    changeField("Time", "23:59");

    expect(screen.getByLabelText("Time")).toHaveValue("23:59");
  });
});

test("shows why the server refused a change", () => {
  renderDetails({ errorMessage: "Task not found" });

  expect(screen.getByRole("alert")).toHaveTextContent("Task not found");
});
