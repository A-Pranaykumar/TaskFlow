import { AnimatePresence } from "motion/react";
import { CheckCheck, RotateCw, SearchX, WifiOff } from "lucide-react";
import EmptyState from "./EmptyState.jsx";
import TaskGroup from "./TaskGroup.jsx";
import { TASK_GROUPS, getGroupLabel } from "../utils/taskGroups.js";
import "./TaskList.css";

// Shows the groups of the current view, or a loading, error or empty message.
function TaskList({
  loadStatus,
  loadError,
  onRetry,
  tasksByGroup,
  activeView,
  isSearching,
  collapsedGroups,
  onToggleGroup,
  now,
  highlightedTaskId,
  onOpenTask,
  onToggleComplete,
}) {
  if (loadStatus === "loading") {
    return <TaskListSkeleton />;
  }

  if (loadStatus === "error") {
    return (
      <EmptyState
        icon={WifiOff}
        tone="error"
        title="Couldn't load your tasks"
        message={loadError}
        action={{ label: "Try again", onClick: onRetry, icon: RotateCw }}
      />
    );
  }

  // Keep the groups that belong to this view and contain at least one task.
  const visibleGroups = TASK_GROUPS.filter((group) => {
    const belongsToView = activeView === "all" || activeView === group.id;
    return belongsToView && tasksByGroup[group.id].length > 0;
  });

  if (visibleGroups.length === 0) {
    return <EmptyState {...getEmptyMessage(activeView, isSearching)} />;
  }

  return (
    <AnimatePresence initial={false}>
      {visibleGroups.map((group) => (
        <TaskGroup
          key={group.id}
          group={group}
          tasks={tasksByGroup[group.id]}
          canCollapse={activeView === "all"}
          isCollapsed={collapsedGroups[group.id] === true}
          onToggleCollapse={onToggleGroup}
          now={now}
          highlightedTaskId={highlightedTaskId}
          onOpenTask={onOpenTask}
          onToggleComplete={onToggleComplete}
        />
      ))}
    </AnimatePresence>
  );
}

function getEmptyMessage(activeView, isSearching) {
  if (isSearching) {
    return { icon: SearchX, title: "No matching tasks", message: "Try a different word." };
  }
  if (activeView === "all") {
    return {
      icon: CheckCheck,
      title: "Your list is clear",
      message: "Use Add task to write down your first one.",
    };
  }
  if (activeView === "completed") {
    return {
      icon: CheckCheck,
      title: "No completed tasks yet",
      message: "Tick a task to see it here.",
    };
  }
  if (activeView === "overdue") {
    return { icon: CheckCheck, title: "Nothing is overdue", message: "You're all caught up." };
  }
  if (activeView === "noDate") {
    return {
      icon: CheckCheck,
      title: "No tasks without a date",
      message: "Everything has a due date.",
    };
  }
  return {
    icon: CheckCheck,
    title: `Nothing here for ${getGroupLabel(activeView)}`,
    message: "Use Add task to plan something.",
  };
}

// Grey placeholder rows shown while tasks are loading.
function TaskListSkeleton() {
  const titleWidths = ["62%", "45%", "74%", "38%", "56%"];

  return (
    <div className="task-skeleton" role="status">
      <span className="visually-hidden">Loading tasks</span>
      <span className="skeleton task-skeleton__heading" />
      {titleWidths.map((width) => (
        <div key={width} className="task-skeleton__row">
          <span className="skeleton task-skeleton__circle" />
          <span className="skeleton task-skeleton__title" style={{ width }} />
        </div>
      ))}
    </div>
  );
}

export default TaskList;
