import { expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Modal from "../../src/components/Modal.jsx";

test("shows its content only while it is open", async () => {
  const { rerender } = render(
    <Modal isOpen={false} onClose={vi.fn()} title="New task">
      Hello
    </Modal>
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

  rerender(
    <Modal isOpen={true} onClose={vi.fn()} title="New task">
      Hello
    </Modal>
  );
  expect(screen.getByRole("dialog", { name: "New task" })).toHaveTextContent("Hello");

  rerender(
    <Modal isOpen={false} onClose={vi.fn()} title="New task">
      Hello
    </Modal>
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

test("puts the cursor in the field marked with data-autofocus", () => {
  render(
    <Modal isOpen={true} onClose={vi.fn()} title="New task">
      <input aria-label="First" />
      <input aria-label="Second" data-autofocus />
    </Modal>
  );

  expect(screen.getByLabelText("Second")).toHaveFocus();
});

test("closes with the close button", async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(<Modal isOpen={true} onClose={onClose} title="New task" />);

  await user.click(screen.getByRole("button", { name: "Close" }));

  expect(onClose).toHaveBeenCalledOnce();
});

test("closes with a click next to the window, but not with a click inside it", async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(
    <Modal isOpen={true} onClose={onClose} title="New task">
      <p>Inside</p>
    </Modal>
  );

  await user.click(screen.getByText("Inside"));
  expect(onClose).not.toHaveBeenCalled();

  // The dark area has no text or role, so we find it by its class.
  await user.click(document.querySelector(".modal__backdrop"));
  expect(onClose).toHaveBeenCalledOnce();
});

test("closes with Escape and lets React play the closing animation", () => {
  const onClose = vi.fn();
  render(<Modal isOpen={true} onClose={onClose} title="New task" />);

  // Browsers send a "cancel" event to a dialog when Escape is pressed.
  const cancelEvent = new Event("cancel", { cancelable: true });
  fireEvent(screen.getByRole("dialog"), cancelEvent);

  expect(onClose).toHaveBeenCalledOnce();
  expect(cancelEvent.defaultPrevented).toBe(true);
});

test("tells React when the browser closed the dialog by itself", () => {
  const onClose = vi.fn();
  render(<Modal isOpen={true} onClose={onClose} title="New task" />);
  const dialog = screen.getByRole("dialog");

  dialog.open = false;
  fireEvent(dialog, new Event("close"));

  expect(onClose).toHaveBeenCalledOnce();
});
