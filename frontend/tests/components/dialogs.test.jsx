import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CategoryDialog from "../../src/components/CategoryDialog.jsx";
import ConfirmDialog from "../../src/components/ConfirmDialog.jsx";
import { makeCategory } from "../helpers/testData.js";

function getButton(name) {
  return screen.getByRole("button", { name });
}

// ------------------------------------------------------
// CATEGORY DIALOG
// ------------------------------------------------------

describe("CategoryDialog", () => {
  const work = makeCategory({ id: "work", name: "Work", color: "#D6336C" });
  const home = makeCategory({ id: "home", name: "Home" });

  // category is null when creating a new one.
  function renderDialog({ category = null, onSave = vi.fn() } = {}) {
    const onClose = vi.fn();
    const onDelete = vi.fn();
    render(
      <CategoryDialog
        isOpen={true}
        category={category}
        categories={[home, work]}
        onClose={onClose}
        onSave={onSave}
        onDelete={onDelete}
      />
    );
    return {
      user: userEvent.setup(),
      onSave,
      onClose,
      onDelete,
      nameField: screen.getByLabelText("Name"),
    };
  }

  test("creates a category with a name and color", async () => {
    const { user, onSave, onClose, nameField } = renderDialog();
    expect(screen.getByRole("dialog", { name: "New category" })).toBeInTheDocument();
    expect(nameField).toHaveFocus();

    await user.keyboard("  Health ");
    await user.click(getButton("Green"));
    expect(getButton("Green")).toHaveAttribute("aria-pressed", "true");
    await user.click(getButton("Create"));

    expect(onSave).toHaveBeenCalledExactlyOnceWith({ name: "Health", color: "#2F9E44" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("accepts any color from the color picker", async () => {
    const { user, onSave } = renderDialog();
    await user.keyboard("Health");

    fireEvent.change(screen.getByLabelText("Custom color"), { target: { value: "#abcdef" } });
    // Screen readers hear that this color is the chosen one.
    expect(screen.getByLabelText("Custom color, selected")).toBeInTheDocument();
    await user.click(getButton("Create"));

    expect(onSave).toHaveBeenCalledWith({ name: "Health", color: "#ABCDEF" });
  });

  test.each([
    ["{Enter}", "Please enter a name."],
    ["   {Enter}", "Please enter a name."],
    ["WORK{Enter}", "You already have a category with this name."],
  ])('typing "%s" shows: %s', async (keys, message) => {
    const { user, onSave, nameField } = renderDialog();

    await user.keyboard(keys);

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(nameField).toBeInvalid();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("a name error is announced, and the cursor returns to the name", async () => {
    const { user, nameField } = renderDialog();

    await user.click(getButton("Create"));

    expect(screen.getByRole("alert")).toHaveTextContent("Please enter a name.");
    expect(nameField).toHaveAccessibleDescription("Please enter a name.");
    expect(nameField).toHaveFocus();
  });

  test("editing starts with the current values and may keep the same name", async () => {
    const { user, onSave, nameField } = renderDialog({ category: work });
    expect(screen.getByRole("dialog", { name: "Edit category" })).toBeInTheDocument();
    expect(nameField).toHaveValue("Work");
    expect(getButton("Pink")).toHaveAttribute("aria-pressed", "true");

    await user.click(getButton("Save"));

    expect(onSave).toHaveBeenCalledWith({ name: "Work", color: "#D6336C" });
  });

  test("asks to delete an existing category", async () => {
    const { user, onDelete } = renderDialog({ category: work });

    await user.click(getButton("Delete"));

    expect(onDelete).toHaveBeenCalledExactlyOnceWith(work);
  });

  test("a new category can't be deleted, only cancelled", async () => {
    const { user, onSave, onClose } = renderDialog();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();

    await user.click(getButton("Cancel"));

    expect(onClose).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("stays open with the text when saving fails", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("No connection."));
    const { user, onClose, nameField } = renderDialog({ onSave });

    await user.keyboard("Health{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("No connection.");
    expect(nameField).toHaveValue("Health");
    expect(onClose).not.toHaveBeenCalled();
    expect(getButton("Create")).toBeEnabled();
  });

  test("pressing Enter twice saves only once", async () => {
    const answer = Promise.withResolvers();
    const { user, onSave } = renderDialog({ onSave: vi.fn(() => answer.promise) });

    await user.keyboard("Health{Enter}{Enter}");

    expect(onSave).toHaveBeenCalledOnce();
    expect(getButton("Create")).toBeDisabled();
  });
});

// ------------------------------------------------------
// CONFIRM DIALOG
// ------------------------------------------------------

describe("ConfirmDialog", () => {
  function renderDialog(onConfirm = vi.fn()) {
    const onClose = vi.fn();
    const dialog = {
      title: "Delete this task?",
      message: "It will be permanently deleted.",
      confirmLabel: "Delete task",
      onConfirm,
    };
    render(<ConfirmDialog dialog={dialog} onClose={onClose} />);
    return { user: userEvent.setup(), onConfirm, onClose };
  }

  test("is closed without a question", () => {
    render(<ConfirmDialog dialog={null} onClose={vi.fn()} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("starts on the safe button, and Cancel does nothing", async () => {
    const { user, onConfirm, onClose } = renderDialog();
    expect(screen.getByRole("dialog", { name: "Delete this task?" })).toHaveTextContent(
      "It will be permanently deleted."
    );
    expect(getButton("Cancel")).toHaveFocus();

    await user.click(getButton("Cancel"));

    expect(onClose).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  test("runs the action and then closes", async () => {
    const { user, onConfirm, onClose } = renderDialog();

    await user.click(getButton("Delete task"));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("can't be pressed twice while it is working", async () => {
    const answer = Promise.withResolvers();
    const { user, onConfirm, onClose } = renderDialog(vi.fn(() => answer.promise));

    await user.click(getButton("Delete task"));
    await user.click(getButton("Delete task"));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(getButton("Cancel")).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test("can't be closed by accident while it is working", async () => {
    const answer = Promise.withResolvers();
    const { user, onClose } = renderDialog(vi.fn(() => answer.promise));
    const dialog = screen.getByRole("dialog");
    await user.click(getButton("Delete task"));

    // Try the close button, the area next to the window, and Escape.
    expect(getButton("Close")).toBeDisabled();
    await user.click(document.querySelector(".modal__backdrop"));
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(onClose).not.toHaveBeenCalled();

    // Some browsers close the dialog anyway. Then it opens again.
    dialog.open = false;
    fireEvent(dialog, new Event("close"));
    expect(dialog.open).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    answer.resolve();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  test("can be closed again after the action failed", async () => {
    const { user, onClose } = renderDialog(vi.fn().mockRejectedValue(new Error("No connection.")));
    await user.click(getButton("Delete task"));
    await screen.findByRole("alert");

    await user.click(getButton("Close"));

    expect(onClose).toHaveBeenCalledOnce();
  });

  test("stays open and shows why the action failed", async () => {
    const { user, onClose } = renderDialog(vi.fn().mockRejectedValue(new Error("No connection.")));

    await user.click(getButton("Delete task"));

    expect(await screen.findByRole("alert")).toHaveTextContent("No connection.");
    expect(onClose).not.toHaveBeenCalled();
    expect(getButton("Delete task")).toBeEnabled();
  });
});
