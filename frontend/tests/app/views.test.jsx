// Finding tasks: searching, sorting, views, groups, shortcuts and the theme.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import { queryTaskGroup, renderApp } from "../helpers/renderApp.js";
import { makeTask } from "../helpers/testData.js";

const NOW = new Date("2026-12-25T12:00:00+05:30");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

const milk = makeTask({ id: "milk", title: "Buy milk", dueDate: "2026-12-25T18:00:00+05:30" });
const rent = makeTask({ id: "rent", title: "Pay the rent", dueDate: "2026-12-30T18:00:00+05:30" });
const doneMilk = makeTask({ id: "done", title: "Drink milk", status: "COMPLETED" });
const tasks = [milk, rent, doneMilk];

function getSearchField() {
  return screen.getByRole("textbox", { name: "Search tasks" });
}

describe("searching", () => {
  test("shows only matching tasks, also completed ones", async () => {
    const { user } = await renderApp({ tasks });

    await user.click(screen.getByRole("button", { name: "Search tasks" }));
    await user.keyboard("MILK");

    expect(screen.getByText("Buy milk")).toBeInTheDocument();
    expect(screen.getByText("Drink milk")).toBeInTheDocument();
    expect(screen.queryByText("Pay the rent")).not.toBeInTheDocument();
  });

  test("Escape closes the search and shows all tasks again", async () => {
    const { user } = await renderApp({ tasks });

    await user.keyboard("/");
    expect(getSearchField()).toHaveFocus();
    await user.keyboard("bread");
    expect(screen.getByText("No matching tasks")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Search tasks" })).not.toBeInTheDocument();
    expect(screen.getByText("Buy milk")).toBeInTheDocument();
    expect(screen.getByText("Pay the rent")).toBeInTheDocument();
  });

  test("searches only inside the current view", async () => {
    const { user } = await renderApp({ tasks });

    await user.click(screen.getByRole("button", { name: "Today" }));
    await user.keyboard("/rent");

    expect(screen.getByText("No matching tasks")).toBeInTheDocument();
  });

  test("folding a group during a search is not remembered", async () => {
    const { user } = await renderApp({ tasks });

    await user.keyboard("/milk");
    await user.click(within(queryTaskGroup("Today")).getByRole("button", { expanded: true }));
    await waitFor(() => expect(screen.queryByText("Buy milk")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Close search" }));
    expect(screen.getByText("Buy milk")).toBeInTheDocument();
  });
});

describe("sorting", () => {
  const sortableTasks = [
    makeTask({ id: "1", title: "Low", priority: "LOW", createdAt: "2026-01-03T00:00:00Z" }),
    makeTask({ id: "2", title: "Urgent", priority: "URGENT", createdAt: "2026-01-01T00:00:00Z" }),
    makeTask({ id: "3", title: "High", priority: "HIGH", createdAt: "2026-01-02T00:00:00Z" }),
  ];

  function getOrder() {
    return screen.getAllByRole("checkbox").map((checkbox) => checkbox.getAttribute("aria-label"));
  }

  test("changes the order and remembers the choice", async () => {
    const { user, unmount } = await renderApp({ tasks: sortableTasks });
    // Without due dates, the newest task comes first.
    expect(getOrder()).toEqual(["Complete Low", "Complete High", "Complete Urgent"]);

    await user.click(screen.getByRole("button", { name: "Sort tasks" }));
    await user.click(screen.getByRole("button", { name: "Priority" }));
    const priorityOrder = ["Complete Urgent", "Complete High", "Complete Low"];
    expect(getOrder()).toEqual(priorityOrder);

    // Open the app again, like after closing the browser.
    unmount();
    await renderApp({ tasks: sortableTasks });
    expect(getOrder()).toEqual(priorityOrder);
  });
});

describe("views", () => {
  test("Today shows only today's tasks", async () => {
    const { user } = await renderApp({ tasks });

    await user.click(screen.getByRole("button", { name: "Today" }));

    expect(screen.getByText("Buy milk")).toBeInTheDocument();
    expect(screen.queryByText("Pay the rent")).not.toBeInTheDocument();
  });

  test("the More menu opens the other groups", async () => {
    const { user } = await renderApp({ tasks });

    await user.click(screen.getByRole("button", { name: "More task groups" }));
    await user.click(screen.getByRole("button", { name: /^Upcoming/, pressed: false }));

    expect(screen.getByText("Pay the rent")).toBeInTheDocument();
    expect(screen.queryByText("Buy milk")).not.toBeInTheDocument();
  });

  test("a new task gets the day of the current view", async () => {
    const { user } = await renderApp({ tasks });

    await user.click(screen.getByRole("button", { name: "Today" }));
    await user.keyboard("n");

    const dialog = screen.getByRole("dialog", { name: "New task" });
    expect(within(dialog).getByRole("button", { name: "Today" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("a task moves to Overdue by itself while the app stays open", async () => {
    // The app checks the time every minute, so this test also controls setInterval.
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: NOW });
    await renderApp({ tasks: [{ ...milk, dueDate: "2026-12-25T12:00:30+05:30" }] });
    expect(queryTaskGroup("Overdue")).not.toBeInTheDocument();

    act(() => vi.advanceTimersByTime(60 * 1000));

    expect(within(queryTaskGroup("Overdue")).getByText("Buy milk")).toBeInTheDocument();
  });
});

describe("folding groups", () => {
  test("Completed starts folded, and opening it is remembered", async () => {
    const { user, unmount } = await renderApp({ tasks });
    expect(screen.queryByText("Drink milk")).not.toBeInTheDocument();

    await user.click(within(queryTaskGroup("Completed")).getByRole("button", { expanded: false }));
    expect(screen.getByText("Drink milk")).toBeInTheDocument();

    unmount();
    await renderApp({ tasks });
    expect(screen.getByText("Drink milk")).toBeInTheDocument();
  });
});

describe("keyboard shortcuts", () => {
  test("N opens the New task window", async () => {
    const { user } = await renderApp({ tasks });

    await user.keyboard("n");

    expect(screen.getByRole("dialog", { name: "New task" })).toBeInTheDocument();
    // The letter itself must not appear in the field.
    expect(screen.getByLabelText("Task name")).toHaveValue("");
  });

  test("N is a normal letter while typing", async () => {
    const { user } = await renderApp({ tasks });

    await user.keyboard("/");
    await user.keyboard("n");

    expect(getSearchField()).toHaveValue("n");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("Ctrl+N is left to the browser", async () => {
    const { user } = await renderApp({ tasks });

    await user.keyboard("{Control>}n{/Control}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("shortcuts are off while a window is open", async () => {
    const { user } = await renderApp({ tasks });

    await user.click(screen.getByText("Buy milk"));
    screen.getByRole("button", { name: "Close" }).focus();
    await user.keyboard("/");

    expect(screen.queryByRole("textbox", { name: "Search tasks" })).not.toBeInTheDocument();
  });
});

test("the chosen theme is applied and remembered", async () => {
  const { user, unmount } = await renderApp();

  await user.click(screen.getByRole("button", { name: "Choose theme" }));
  await user.click(screen.getByRole("button", { name: "Dark" }));
  expect(document.documentElement).toHaveAttribute("data-theme", "dark");

  unmount();
  document.documentElement.removeAttribute("data-theme");
  await renderApp();
  expect(document.documentElement).toHaveAttribute("data-theme", "dark");
});
