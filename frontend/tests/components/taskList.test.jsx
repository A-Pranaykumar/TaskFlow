import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TaskGroup from "../../src/components/TaskGroup.jsx";
import TaskList from "../../src/components/TaskList.jsx";
import TaskRow from "../../src/components/TaskRow.jsx";
import { TASK_GROUPS, groupTasks } from "../../src/utils/taskGroups.js";
import { makeCategory, makeSubtask, makeTask } from "../helpers/testData.js";

const NOW = new Date("2026-12-25T12:00:00+05:30");

// ------------------------------------------------------
// TASK ROW
// ------------------------------------------------------

describe("TaskRow", () => {
  function renderRows(tasks, props) {
    const onOpen = vi.fn();
    const onToggleComplete = vi.fn();
    render(
      <ul>
        {tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            groupId="upcoming"
            now={NOW}
            onOpen={onOpen}
            onToggleComplete={onToggleComplete}
            {...props}
          />
        ))}
      </ul>
    );
    return { onOpen, onToggleComplete };
  }

  test("shows the details that are worth knowing", () => {
    renderRows([
      makeTask({
        title: "Buy milk",
        priority: "HIGH",
        status: "IN_PROGRESS",
        dueDate: "2026-12-28T23:59:00+05:30",
        category: makeCategory({ name: "Shopping" }),
        subtasks: [makeSubtask({ id: "1", isCompleted: true }), makeSubtask({ id: "2" })],
      }),
    ]);

    expect(screen.getByText("Buy milk")).toBeInTheDocument();
    expect(screen.getByText("Shopping")).toBeInTheDocument();
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByText("In progress")).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
    // The date is in the page twice: once for phones and once for wide screens.
    expect(screen.getAllByText("28 Dec")).toHaveLength(2);
  });

  test("does not mention the normal priority", () => {
    renderRows([makeTask({ priority: "MEDIUM" })]);

    expect(screen.queryByText("Medium")).not.toBeInTheDocument();
  });

  test("a completed task shows only its title", () => {
    renderRows([makeTask({ title: "Buy milk", status: "COMPLETED", priority: "HIGH" })]);

    expect(screen.getByRole("checkbox", { name: "Reopen Buy milk" })).toBeChecked();
    expect(screen.queryByText("High")).not.toBeInTheDocument();
  });

  test("a click on the title opens the details", async () => {
    const user = userEvent.setup();
    const { onOpen, onToggleComplete } = renderRows([makeTask({ title: "Buy milk" })]);

    await user.click(screen.getByText("Buy milk"));

    expect(onOpen).toHaveBeenCalledExactlyOnceWith("task-1");
    expect(onToggleComplete).not.toHaveBeenCalled();
  });

  describe("completing", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function passTime(milliseconds) {
      act(() => vi.advanceTimersByTime(milliseconds));
    }

    test("shows the check mark first and reports the change afterwards", () => {
      const task = makeTask({ title: "Buy milk" });
      const { onToggleComplete } = renderRows([task]);
      const checkbox = screen.getByRole("checkbox", { name: "Complete Buy milk" });

      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();
      expect(onToggleComplete).not.toHaveBeenCalled();

      passTime(240);
      expect(onToggleComplete).toHaveBeenCalledExactlyOnceWith(task);
    });

    test("ignores a quick second click", () => {
      const { onToggleComplete } = renderRows([makeTask()]);
      const checkbox = screen.getByRole("checkbox");

      fireEvent.click(checkbox);
      fireEvent.click(checkbox);
      passTime(240);

      expect(onToggleComplete).toHaveBeenCalledOnce();
    });

    test("keyboard users continue at the next task", () => {
      renderRows([makeTask({ id: "1", title: "First" }), makeTask({ id: "2", title: "Second" })]);
      const first = screen.getByRole("checkbox", { name: "Complete First" });
      first.focus();

      // A click made with the keyboard has a "detail" of 0.
      fireEvent.click(first, { detail: 0 });
      passTime(240);

      expect(screen.getByRole("checkbox", { name: "Complete Second" })).toHaveFocus();
    });
  });
});

// ------------------------------------------------------
// TASK GROUP
// ------------------------------------------------------

describe("TaskGroup", () => {
  function renderGroup(props) {
    const onToggleCollapse = vi.fn();
    render(
      <TaskGroup
        group={TASK_GROUPS.find((group) => group.id === "today")}
        tasks={[makeTask({ id: "1", title: "First" }), makeTask({ id: "2", title: "Second" })]}
        canCollapse={true}
        isCollapsed={false}
        onToggleCollapse={onToggleCollapse}
        now={NOW}
        onOpenTask={vi.fn()}
        onToggleComplete={vi.fn()}
        {...props}
      />
    );
    return { onToggleCollapse };
  }

  test("shows its name, the number of tasks and the tasks", () => {
    renderGroup();

    expect(screen.getByRole("region", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByRole("heading")).toHaveTextContent("Today2");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  test("can be folded", async () => {
    const user = userEvent.setup();
    const { onToggleCollapse } = renderGroup();

    await user.click(screen.getByRole("button", { expanded: true }));

    expect(onToggleCollapse).toHaveBeenCalledExactlyOnceWith("today");
  });

  test("hides its tasks while it is folded", () => {
    renderGroup({ isCollapsed: true });

    expect(screen.getByRole("button", { expanded: false })).toBeInTheDocument();
    expect(screen.queryByText("First")).not.toBeInTheDocument();
  });

  test("is always open when it is the only group on screen", () => {
    renderGroup({ canCollapse: false, isCollapsed: true });

    expect(screen.getByText("First")).toBeInTheDocument();
    expect(screen.queryByRole("button", { expanded: true })).not.toBeInTheDocument();
  });
});

// ------------------------------------------------------
// TASK LIST
// ------------------------------------------------------

describe("TaskList", () => {
  function renderList({ tasks = [], ...props } = {}) {
    const onRetry = vi.fn();
    render(
      <TaskList
        loadStatus="ready"
        loadError=""
        onRetry={onRetry}
        tasksByGroup={groupTasks(tasks, NOW)}
        activeView="all"
        isSearching={false}
        collapsedGroups={{}}
        onToggleGroup={vi.fn()}
        now={NOW}
        onOpenTask={vi.fn()}
        onToggleComplete={vi.fn()}
        {...props}
      />
    );
    return { onRetry };
  }

  const tasks = [
    makeTask({ id: "1", title: "Someday" }),
    makeTask({ id: "2", title: "Evening", dueDate: "2026-12-25T20:00:00+05:30" }),
    makeTask({ id: "3", title: "Late", dueDate: "2026-12-24T20:00:00+05:30" }),
  ];

  test("shows that tasks are loading", () => {
    renderList({ loadStatus: "loading" });

    expect(screen.getByRole("status")).toHaveTextContent("Loading tasks");
  });

  test("shows why loading failed and can try again", async () => {
    const user = userEvent.setup();
    const { onRetry } = renderList({ loadStatus: "error", loadError: "No connection" });

    expect(screen.getByText("Couldn't load your tasks")).toBeInTheDocument();
    expect(screen.getByText("No connection")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  test("shows the groups in a fixed order and leaves out empty ones", () => {
    renderList({ tasks });

    const groupNames = screen
      .getAllByRole("region")
      .map((region) => region.getAttribute("aria-label"));
    expect(groupNames).toEqual(["Overdue", "Today", "No date"]);
  });

  test("shows only the group of the current view", () => {
    renderList({ tasks, activeView: "today" });

    expect(screen.getByText("Evening")).toBeInTheDocument();
    expect(screen.queryByText("Late")).not.toBeInTheDocument();
    expect(screen.queryByText("Someday")).not.toBeInTheDocument();
  });

  test.each([
    ["all", "Your list is clear"],
    ["completed", "No completed tasks yet"],
    ["overdue", "Nothing is overdue"],
    ["noDate", "No tasks without a date"],
    ["tomorrow", "Nothing here for Tomorrow"],
  ])("an empty view %s says: %s", (activeView, message) => {
    renderList({ activeView });

    expect(screen.getByRole("heading", { name: message })).toBeInTheDocument();
  });

  test("a search without results has its own message", () => {
    renderList({ isSearching: true });

    expect(screen.getByRole("heading", { name: "No matching tasks" })).toBeInTheDocument();
  });
});
