import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Checkbox from "../../src/components/Checkbox.jsx";
import EmptyState from "../../src/components/EmptyState.jsx";
import Notice from "../../src/components/Notice.jsx";
import SaveIndicator from "../../src/components/SaveIndicator.jsx";
import TodayBanner from "../../src/components/TodayBanner.jsx";

describe("Checkbox", () => {
  test("tells screen readers its name and state", () => {
    const { rerender } = render(<Checkbox checked={false} onChange={vi.fn()} label="Buy milk" />);
    const checkbox = screen.getByRole("checkbox", { name: "Buy milk" });
    expect(checkbox).not.toBeChecked();

    rerender(<Checkbox checked={true} onChange={vi.fn()} label="Buy milk" />);
    expect(checkbox).toBeChecked();
  });

  test("works with the mouse and the keyboard", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Checkbox checked={false} onChange={onChange} label="Buy milk" />);

    await user.click(screen.getByRole("checkbox"));
    await user.keyboard(" ");

    expect(onChange).toHaveBeenCalledTimes(2);
  });
});

describe("EmptyState", () => {
  test("shows the message and runs the action", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <EmptyState title="Oh no" message="It failed" action={{ label: "Try again", onClick }} />
    );

    expect(screen.getByRole("heading", { name: "Oh no" })).toBeInTheDocument();
    expect(screen.getByText("It failed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  test("has no button without an action", () => {
    render(<EmptyState title="Your list is clear" />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("TodayBanner", () => {
  const now = new Date("2026-12-25T12:00:00+05:30");

  test("shows the date and today's progress", () => {
    render(<TodayBanner now={now} progress={{ total: 5, completed: 2, percentage: 40 }} />);

    expect(screen.getByRole("heading", { name: "My tasks" })).toBeInTheDocument();
    const banner = screen.getByRole("region", { name: "Today" });
    expect(banner).toHaveTextContent("Friday, 25 December");
    expect(banner).toHaveTextContent("2 of 5 done today");
  });

  test("says when nothing is due today", () => {
    render(<TodayBanner now={now} progress={{ total: 0, completed: 0, percentage: 0 }} />);

    expect(screen.getByText("Nothing due today")).toBeInTheDocument();
  });

  test("does not claim anything while the tasks are loading", () => {
    render(<TodayBanner now={now} progress={null} />);

    expect(screen.queryByText("Nothing due today")).not.toBeInTheDocument();
    expect(screen.queryByText(/done today/)).not.toBeInTheDocument();
  });
});

describe("SaveIndicator", () => {
  test.each([
    ["saving", "Saving…"],
    ["saved", "Saved"],
    ["refused", "Not saved"],
  ])("status %s shows %s", (status, text) => {
    render(<SaveIndicator status={status} onRetry={vi.fn()} />);

    expect(screen.getByRole("status")).toHaveTextContent(text);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  test("offers to retry after a connection problem", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<SaveIndicator status="error" onRetry={onRetry} />);
    // The change may have been saved, for example when only the answer got lost.
    expect(screen.getByRole("status")).toHaveTextContent("Not confirmed");
    expect(screen.getByRole("status")).not.toHaveTextContent("Not saved");

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("Notice", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("shows the message and runs its actions", () => {
    const onUndo = vi.fn();
    render(
      <Notice
        message="Task completed"
        detail="Buy milk"
        actions={[{ label: "Undo", onClick: onUndo }]}
      />
    );

    expect(screen.getByText("Task completed")).toBeInTheDocument();
    expect(screen.getByText("Buy milk")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledOnce();
  });

  test("disappears after 6.5 seconds", () => {
    const onTimeout = vi.fn();
    render(<Notice message="Task completed" onTimeout={onTimeout} />);

    vi.advanceTimersByTime(6499);
    expect(onTimeout).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onTimeout).toHaveBeenCalledOnce();
  });

  test("stays while the user points at it", () => {
    const onTimeout = vi.fn();
    render(<Notice message="Task completed" onTimeout={onTimeout} />);
    const message = screen.getByText("Task completed");

    fireEvent.mouseOver(message);
    vi.advanceTimersByTime(20000);
    expect(onTimeout).not.toHaveBeenCalled();

    fireEvent.mouseOut(message);
    vi.advanceTimersByTime(6500);
    expect(onTimeout).toHaveBeenCalledOnce();
  });

  test("stays while a button inside it has keyboard focus", () => {
    const onTimeout = vi.fn();
    render(
      <Notice
        message="Task completed"
        actions={[{ label: "Undo", onClick: vi.fn() }]}
        onTimeout={onTimeout}
      />
    );

    fireEvent.focus(screen.getByRole("button", { name: "Undo" }));
    vi.advanceTimersByTime(20000);

    expect(onTimeout).not.toHaveBeenCalled();
  });
});
