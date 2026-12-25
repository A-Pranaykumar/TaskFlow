import { Star } from "lucide-react";
import Checkbox from "./Checkbox.jsx";
import TaskMeta from "./TaskMeta.jsx";
import { getSubtaskProgress, isTaskCompleted } from "../utils/taskUtils.js";

// One task in the board (Kanban) view.
// Cards can be dragged to another column with a mouse to change their status.
function TaskCard({ task, now, isSelected, onOpen, onToggleComplete, onToggleStar, onDragStart }) {
  const isCompleted = isTaskCompleted(task);
  const subtaskProgress = getSubtaskProgress(task);

  let subtaskPercentage = 0;
  if (subtaskProgress.total > 0) {
    subtaskPercentage = (subtaskProgress.completed / subtaskProgress.total) * 100;
  }

  function handleDragStart(event) {
    // Remember which task is being dragged; the column reads it on drop.
    event.dataTransfer.setData("text/plain", task.id);
    event.dataTransfer.effectAllowed = "move";
    onDragStart(task.id);
  }

  return (
    <article
      className="task-card"
      data-completed={isCompleted}
      data-selected={isSelected}
      draggable
      onDragStart={handleDragStart}
    >
      <div className="task-card__top">
        <Checkbox
          checked={isCompleted}
          onChange={() => onToggleComplete(task)}
          label={isCompleted ? `Reopen "${task.title}"` : `Complete "${task.title}"`}
          priority={task.priority}
        />

        <button type="button" className="task-card__title" onClick={() => onOpen(task.id)}>
          {task.title}
        </button>

        <button
          type="button"
          className="icon-button icon-button--small task-card__star"
          data-starred={task.isStarred}
          aria-pressed={task.isStarred}
          aria-label={task.isStarred ? "Unstar task" : "Star task"}
          onClick={() => onToggleStar(task)}
        >
          <Star size={14} fill={task.isStarred ? "currentColor" : "none"} />
        </button>
      </div>

      <TaskMeta task={task} now={now} showPriority />

      {subtaskProgress.total > 0 && (
        <div className="task-card__progress" aria-hidden="true">
          <span style={{ width: `${subtaskPercentage}%` }} />
        </div>
      )}
    </article>
  );
}

export default TaskCard;
