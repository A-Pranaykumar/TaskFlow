import { describe, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SubtaskList from "../../src/components/SubtaskList.jsx";
import { makeSubtask } from "../helpers/testData.js";

const subtask = makeSubtask({ title: "Find a bag" });

function renderSubtasks({ subtasks = [subtask], ...changedActions } = {}) {
  const actions = {
    create: vi.fn(),
    toggle: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
    ...changedActions,
  };
  render(<SubtaskList subtasks={subtasks} actions={actions} />);
  return { user: userEvent.setup(), actions };
}

test("shows the subtasks and how many are done", () => {
  renderSubtasks({
    subtasks: [subtask, makeSubtask({ id: "2", title: "Go to the shop", isCompleted: true })],
  });

  expect(screen.getByText("1/2")).toBeInTheDocument();
  expect(screen.getByRole("checkbox", { name: "Find a bag" })).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Go to the shop" })).toBeChecked();
});

describe("adding", () => {
  test("saves the subtask and clears the field", async () => {
    const { user, actions } = renderSubtasks();
    const field = screen.getByLabelText("New subtask");

    await user.type(field, "  Pay  {Enter}");

    expect(actions.create).toHaveBeenCalledExactlyOnceWith("Pay");
    await waitFor(() => expect(field).toHaveValue(""));
  });

  test("ignores an empty name", async () => {
    const { user, actions } = renderSubtasks();

    await user.type(screen.getByLabelText("New subtask"), "   {Enter}");

    expect(actions.create).not.toHaveBeenCalled();
  });

  test("keeps the text when saving fails", async () => {
    const create = vi.fn().mockRejectedValue(new Error("No connection."));
    const { user } = renderSubtasks({ create });

    await user.type(screen.getByLabelText("New subtask"), "Pay{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save the subtask. No connection."
    );
    expect(screen.getByLabelText("New subtask")).toHaveValue("Pay");
  });

  test("pressing Enter twice adds only one subtask", async () => {
    const answer = Promise.withResolvers();
    const { user, actions } = renderSubtasks({ create: vi.fn(() => answer.promise) });

    await user.type(screen.getByLabelText("New subtask"), "Pay{Enter}{Enter}");

    expect(actions.create).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Add subtask" })).toBeDisabled();
  });
});

test("can be ticked and deleted", async () => {
  const { user, actions } = renderSubtasks();

  await user.click(screen.getByRole("checkbox", { name: "Find a bag" }));
  await user.click(screen.getByRole("button", { name: "Delete subtask Find a bag" }));

  expect(actions.toggle).toHaveBeenCalledExactlyOnceWith(subtask);
  expect(actions.remove).toHaveBeenCalledExactlyOnceWith(subtask);
});

describe("renaming", () => {
  async function startRenaming(user) {
    await user.click(screen.getByRole("button", { name: "Rename subtask Find a bag" }));
    const field = screen.getByLabelText("Subtask name");
    expect(field).toHaveFocus();
    await user.clear(field);
    return field;
  }

  test("Enter saves the new name", async () => {
    const { user, actions } = renderSubtasks();

    await startRenaming(user);
    await user.keyboard("Find two bags{Enter}");

    expect(actions.rename).toHaveBeenCalledExactlyOnceWith(subtask, "Find two bags");
    await waitFor(() => {
      expect(screen.queryByLabelText("Subtask name")).not.toBeInTheDocument();
    });
  });

  test("Escape cancels", async () => {
    const { user, actions } = renderSubtasks();

    await startRenaming(user);
    await user.keyboard("Something else{Escape}");

    expect(actions.rename).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Subtask name")).not.toBeInTheDocument();
  });

  test.each(["{Enter}", "Find a bag{Enter}"])(
    'an empty or unchanged name is not saved ("%s")',
    async (keys) => {
      const { user, actions } = renderSubtasks();

      await startRenaming(user);
      await user.keyboard(keys);

      expect(actions.rename).not.toHaveBeenCalled();
      expect(screen.getByText("Find a bag")).toBeInTheDocument();
    }
  );

  test("keeps the new text when saving fails", async () => {
    const rename = vi.fn().mockRejectedValue(new Error("No connection."));
    const { user } = renderSubtasks({ rename });

    const field = await startRenaming(user);
    await user.keyboard("Find two bags{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("No connection.");
    expect(field).toHaveValue("Find two bags");
  });
});
