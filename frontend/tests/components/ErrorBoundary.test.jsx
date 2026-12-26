import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ErrorBoundary from "../../src/components/ErrorBoundary.jsx";

function BrokenComponent() {
  throw new Error("Internal details");
}

beforeEach(() => {
  // React logs every crash. Keep the test output clean.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("shows the app when nothing is wrong", () => {
  render(<ErrorBoundary>My tasks</ErrorBoundary>);

  expect(screen.getByText("My tasks")).toBeInTheDocument();
});

test("shows a message without technical details and offers to reload", async () => {
  const user = userEvent.setup();
  const onReload = vi.fn();
  render(
    <ErrorBoundary onReload={onReload}>
      <BrokenComponent />
    </ErrorBoundary>
  );

  expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
  expect(screen.queryByText(/Internal details/)).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Reload page" }));
  expect(onReload).toHaveBeenCalledOnce();
});
