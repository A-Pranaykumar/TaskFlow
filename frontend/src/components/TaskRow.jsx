import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ChevronRight, CircleDashed, Clock3, Flag, ListChecks, Tag } from "lucide-react";
import Checkbox from "./Checkbox.jsx";
import { getRowTimeLabel } from "../utils/taskGroups.js";
import { getPriorityLabel, getSubtaskProgress, isTaskCompleted } from "../utils/taskUtils.js";
import "./TaskRow.css";

// How long the check mark and strikethrough play before the task moves away.
const CHECK_ANIMATION_TIME = 240;

// The row is about to move, so keyboard users continue at a neighbouring task.
function focusNeighbourCheckbox(currentCheckbox) {
  const checkboxes = Array.from(document.querySelectorAll(".task-row .checkbox"));
  const index = checkboxes.indexOf(currentCheckbox);
  const neighbour = checkboxes[index + 1] || checkboxes[index - 1];
  if (neighbour) {
    neighbour.focus();
  }
}

// One task. The checkbox completes or reopens it, the rest of the row opens the details.
function TaskRow({ task, groupId, now, isHighlighted, onOpen, onToggleComplete }) {
  const [isChanging, setIsChanging] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  const isCompleted = isTaskCompleted(task);
  // While changing, already show the new state.
  const looksCompleted = isChanging ? !isCompleted : isCompleted;

  function handleToggle(event) {
    // Ignore a second click while the first one is still playing.
    if (isChanging) {
      return;
    }

    const checkbox = event.currentTarget;
    // A click made with the keyboard has a "detail" of 0.
    const usedKeyboard = event.detail === 0;
    setIsChanging(true);

    window.setTimeout(
      () => {
        if (usedKeyboard) {
          focusNeighbourCheckbox(checkbox);
        }
        onToggleComplete(task);
        // Normally the row is gone by now. This resets it in case it had to stay.
        window.setTimeout(() => setIsChanging(false), 600);
      },
      shouldReduceMotion ? 0 : CHECK_ANIMATION_TIME
    );
  }

  return (
    <motion.li
      className="task-row"
      data-task-id={task.id}
      data-completed={looksCompleted}
      data-highlighted={isHighlighted}
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="task-row__inner">
        <Checkbox
          checked={looksCompleted}
          onChange={handleToggle}
          label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
        />

        <button type="button" className="task-row__open" onClick={() => onOpen(task.id)}>
          <span className="task-row__info">
            <span className="task-row__title" dir="auto">
              <span className="task-row__title-text">{task.title}</span>
            </span>
            {!isCompleted && (
              <TaskRowMeta task={task} timeLabel={getRowTimeLabel(task, groupId, now)} />
            )}
          </span>

          {!isCompleted && (
            <span className="task-row__time">{getRowTimeLabel(task, groupId, now)}</span>
          )}
          <ChevronRight className="task-row__chevron" size={17} aria-hidden="true" />
        </button>
      </div>
    </motion.li>
  );
}

// The small line under the title. It only shows details that are worth knowing.
function TaskRowMeta({ task, timeLabel }) {
  const subtaskProgress = getSubtaskProgress(task);

  return (
    <span className="task-row__meta">
      {/* On phones the time moves here from the right side of the row. */}
      {timeLabel && (
        <span className="task-row__meta-item task-row__meta-item--time">
          <Clock3 size={14} aria-hidden="true" />
          {timeLabel}
        </span>
      )}

      {task.category && (
        <span className="task-row__meta-item">
          <Tag size={14} color={task.category.color} aria-hidden="true" />
          {task.category.name}
        </span>
      )}

      {/* Medium is the normal priority, so it isn't worth mentioning. */}
      {task.priority !== "MEDIUM" && (
        <span className="task-row__meta-item">
          <Flag size={14} aria-hidden="true" />
          {getPriorityLabel(task.priority)}
        </span>
      )}

      {subtaskProgress.total > 0 && (
        <span className="task-row__meta-item">
          <ListChecks size={16} aria-hidden="true" />
          {subtaskProgress.completed}/{subtaskProgress.total}
          <span className="task-row__meter" aria-hidden="true">
            <span
              className="task-row__meter-fill"
              style={{ width: `${subtaskProgress.percentage}%` }}
            />
          </span>
        </span>
      )}

      {task.status === "IN_PROGRESS" && (
        <span className="task-row__meta-item">
          <CircleDashed size={14} aria-hidden="true" />
          In progress
        </span>
      )}
    </span>
  );
}

export default TaskRow;
