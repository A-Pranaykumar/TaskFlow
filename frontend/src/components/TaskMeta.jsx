import { Calendar, Flag, ListChecks } from "lucide-react";
import { formatDueLabel, getDateKey } from "../utils/dateUtils.js";
import {
  getPriorityLabel,
  getSubtaskProgress,
  isTaskCompleted,
  isTaskOverdue,
} from "../utils/taskUtils.js";
import "./TaskMeta.css";

// The small details under a task title: due date, priority, subtasks and category.
// Only useful information is shown, to keep rows calm and easy to scan.
function TaskMeta({ task, now, showPriority = false }) {
  const subtaskProgress = getSubtaskProgress(task);
  const isOverdue = isTaskOverdue(task, now);
  const isCompleted = isTaskCompleted(task);

  let dueTone = "default";
  if (task.dueDate !== null && !isCompleted) {
    if (isOverdue) {
      dueTone = "overdue";
    } else if (getDateKey(new Date(task.dueDate)) === getDateKey(now)) {
      dueTone = "today";
    }
  }

  // Always show urgent and high priority. Show the others only when asked to.
  const isImportantPriority = task.priority === "URGENT" || task.priority === "HIGH";
  const shouldShowPriority = showPriority || isImportantPriority;

  const hasAnything =
    task.dueDate !== null || shouldShowPriority || subtaskProgress.total > 0 || task.category;

  if (!hasAnything) {
    return null;
  }

  return (
    <span className="task-meta">
      {task.dueDate !== null && (
        <span className={`task-meta__item task-meta__due task-meta__due--${dueTone}`}>
          <Calendar size={12} aria-hidden="true" />
          {isOverdue && <span className="visually-hidden">Overdue: </span>}
          {formatDueLabel(task.dueDate, now)}
        </span>
      )}

      {shouldShowPriority && (
        <span className={`task-meta__item task-meta__priority--${task.priority.toLowerCase()}`}>
          <Flag size={12} aria-hidden="true" />
          {getPriorityLabel(task.priority)}
        </span>
      )}

      {subtaskProgress.total > 0 && (
        <span
          className="task-meta__item"
          aria-label={`${subtaskProgress.completed} of ${subtaskProgress.total} subtasks done`}
        >
          <ListChecks size={12} aria-hidden="true" />
          {subtaskProgress.completed}/{subtaskProgress.total}
        </span>
      )}

      {task.category && (
        <span className="task-meta__item task-meta__category">
          <span className="color-dot" style={{ background: task.category.color }} aria-hidden="true" />
          <span className="task-meta__category-name">{task.category.name}</span>
        </span>
      )}
    </span>
  );
}

export default TaskMeta;
