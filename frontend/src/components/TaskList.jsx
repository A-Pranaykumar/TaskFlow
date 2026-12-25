import { useState } from "react";
import { AnimatePresence } from "motion/react";
import { ChevronDown, CircleCheckBig, RotateCw, WifiOff } from "lucide-react";
import TaskRow from "./TaskRow.jsx";
import EmptyState from "./EmptyState.jsx";
import { isTaskCompleted } from "../utils/taskUtils.js";
import "./TaskList.css";

// The list view. Unfinished tasks come first; finished ones sit in a
// collapsible "Completed" group at the bottom, so the list stays focused.
function TaskList({
  tasks,
  isLoading,
  error,
  onRetry,
  emptyState,
  groupCompleted,
  now,
  selectedTaskId,
  onOpenTask,
  onToggleComplete,
  onToggleStar,
}) {
  const [isCompletedGroupOpen, setIsCompletedGroupOpen] = useState(true);

  if (isLoading) {
    return <TaskListSkeleton />;
  }

  if (error) {
    return (
      <EmptyState
        icon={WifiOff}
        tone="error"
        title="Couldn't load your tasks"
        message={error}
        action={{ label: "Try again", onClick: onRetry, icon: RotateCw }}
      />
    );
  }

  if (tasks.length === 0) {
    return <EmptyState {...emptyState} />;
  }

  // Shared props for every row, so each <TaskRow> below stays short.
  function renderRow(task) {
    return (
      <TaskRow
        key={task.id}
        task={task}
        now={now}
        isSelected={task.id === selectedTaskId}
        onOpen={onOpenTask}
        onToggleComplete={onToggleComplete}
        onToggleStar={onToggleStar}
      />
    );
  }

  // In the "Completed" view everything is completed, so no grouping is needed.
  if (!groupCompleted) {
    return (
      <ul className="task-list">
        <AnimatePresence initial={false}>{tasks.map(renderRow)}</AnimatePresence>
      </ul>
    );
  }

  const openTasks = tasks.filter((task) => !isTaskCompleted(task));
  const completedTasks = tasks.filter(isTaskCompleted);

  return (
    <div className="task-list-groups">
      {openTasks.length === 0 && (
        <div className="task-list__all-done">
          <CircleCheckBig size={16} aria-hidden="true" />
          Everything here is done. Nice work.
        </div>
      )}

      {openTasks.length > 0 && (
        <ul className="task-list">
          <AnimatePresence initial={false}>{openTasks.map(renderRow)}</AnimatePresence>
        </ul>
      )}

      {completedTasks.length > 0 && (
        <section className="task-list__completed">
          <button
            type="button"
            className="task-list__group-toggle"
            onClick={() => setIsCompletedGroupOpen(!isCompletedGroupOpen)}
            aria-expanded={isCompletedGroupOpen}
          >
            <ChevronDown
              size={15}
              className="task-list__chevron"
              data-open={isCompletedGroupOpen}
              aria-hidden="true"
            />
            Completed
            <span className="task-list__group-count">{completedTasks.length}</span>
          </button>

          {isCompletedGroupOpen && (
            <ul className="task-list">
              <AnimatePresence initial={false}>{completedTasks.map(renderRow)}</AnimatePresence>
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

// Grey placeholder rows shown while tasks are loading.
function TaskListSkeleton() {
  const titleWidths = ["62%", "45%", "74%", "38%", "56%"];

  return (
    <ul className="task-list" aria-busy="true" aria-label="Loading tasks">
      {titleWidths.map((width) => (
        <li key={width} className="task-row task-row--skeleton">
          <div className="task-row__inner">
            <span className="skeleton task-row__skeleton-check" />
            <div className="task-row__skeleton-lines">
              <span className="skeleton task-row__skeleton-title" style={{ width }} />
              <span className="skeleton task-row__skeleton-meta" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default TaskList;
