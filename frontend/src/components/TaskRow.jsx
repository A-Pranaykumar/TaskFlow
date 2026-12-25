import { motion } from "motion/react";
import { Star } from "lucide-react";
import Checkbox from "./Checkbox.jsx";
import TaskMeta from "./TaskMeta.jsx";
import { isTaskCompleted } from "../utils/taskUtils.js";

// One task in the list view.
// Clicking the row opens the task details; the checkbox and star work on their own.
function TaskRow({ task, now, isSelected, onOpen, onToggleComplete, onToggleStar }) {
  const isCompleted = isTaskCompleted(task);

  return (
    <motion.li
      className="task-row"
      data-completed={isCompleted}
      data-selected={isSelected}
      data-in-progress={task.status === "IN_PROGRESS"}
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0, transition: { duration: 0.2 } }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="task-row__inner">
        <Checkbox
          checked={isCompleted}
          onChange={() => onToggleComplete(task)}
          label={isCompleted ? `Reopen "${task.title}"` : `Complete "${task.title}"`}
          priority={task.priority}
        />

        <button type="button" className="task-row__main" onClick={() => onOpen(task.id)}>
          <span className="task-row__title">
            {task.status === "IN_PROGRESS" && (
              <span className="task-row__progress-badge">In progress</span>
            )}
            <span className="task-row__title-text">{task.title}</span>
          </span>
          <TaskMeta task={task} now={now} />
        </button>

        <button
          type="button"
          className="icon-button task-row__star"
          data-starred={task.isStarred}
          aria-pressed={task.isStarred}
          aria-label={task.isStarred ? "Unstar task" : "Star task"}
          onClick={() => onToggleStar(task)}
        >
          <motion.span
            initial={false}
            animate={task.isStarred ? { scale: [1, 1.3, 1], rotate: [0, -12, 0] } : { scale: 1 }}
            transition={{ duration: 0.3 }}
            style={{ display: "grid" }}
          >
            <Star size={16} fill={task.isStarred ? "currentColor" : "none"} />
          </motion.span>
        </button>
      </div>
    </motion.li>
  );
}

export default TaskRow;
