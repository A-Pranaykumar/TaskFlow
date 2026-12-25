import { useState } from "react";
import { Circle, CircleCheck, CircleDot, Star, Trash2, X } from "lucide-react";
import Checkbox from "./Checkbox.jsx";
import SegmentedControl from "./SegmentedControl.jsx";
import DueDateField from "./DueDateField.jsx";
import SubtaskList from "./SubtaskList.jsx";
import { formatTimeAgo } from "../utils/dateUtils.js";
import {
  DESCRIPTION_MAX_LENGTH,
  PRIORITY_OPTIONS,
  TITLE_MAX_LENGTH,
  isTaskCompleted,
  isTaskOverdue,
} from "../utils/taskUtils.js";
import "./TaskDetails.css";

const STATUS_CONTROL_OPTIONS = [
  { value: "PENDING", label: "Pending", icon: Circle },
  { value: "IN_PROGRESS", label: "In progress", icon: CircleDot },
  { value: "COMPLETED", label: "Done", icon: CircleCheck },
];

const PRIORITY_COLORS = {
  URGENT: "var(--priority-urgent)",
  HIGH: "var(--priority-high)",
  MEDIUM: "var(--priority-medium)",
  LOW: "var(--priority-low)",
};

const PRIORITY_CONTROL_OPTIONS = PRIORITY_OPTIONS.map((option) => ({
  ...option,
  color: PRIORITY_COLORS[option.value],
}));

// Grows a textarea to fit its text, so long titles never need a scrollbar.
function resizeTextarea(textarea) {
  if (!textarea) {
    return;
  }
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

// The task editor. Every change is saved straight away:
// buttons and dropdowns save on click, text fields save when you leave them.
//
// The parent renders this with key={task.id}, so React creates a fresh
// component (with fresh text drafts) whenever a different task is opened.
function TaskDetails({
  task,
  categories,
  now,
  onClose,
  onSaveChanges,
  onDelete,
  onCreateSubtask,
  onToggleSubtask,
  onRenameSubtask,
  onDeleteSubtask,
}) {
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [descriptionDraft, setDescriptionDraft] = useState(task.description || "");
  const [titleError, setTitleError] = useState("");

  const isCompleted = isTaskCompleted(task);
  const isOverdue = isTaskOverdue(task, now);

  function saveTitle() {
    const trimmedTitle = titleDraft.trim();

    if (trimmedTitle === "") {
      // Titles can't be empty: show a hint and put the old title back.
      setTitleError("A task needs a title.");
      setTitleDraft(task.title);
      return;
    }

    setTitleError("");
    if (trimmedTitle !== task.title) {
      onSaveChanges({ title: trimmedTitle });
    }
  }

  function handleTitleKeyDown(event) {
    // Enter saves instead of adding a new line.
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
  }

  function saveDescription() {
    const trimmedDescription = descriptionDraft.trim();
    const currentDescription = task.description || "";

    if (trimmedDescription !== currentDescription) {
      // An empty description is saved as null (no description).
      onSaveChanges({ description: trimmedDescription === "" ? null : trimmedDescription });
    }
  }

  function handleCategoryChange(event) {
    const newCategoryId = event.target.value;
    onSaveChanges({ categoryId: newCategoryId === "" ? null : newCategoryId });
  }

  const descriptionIsLong = descriptionDraft.length > DESCRIPTION_MAX_LENGTH - 500;

  return (
    <div className="task-details">
      {/* ---------- Top bar ---------- */}
      <div className="task-details__toolbar">
        <span className="task-details__eyebrow">
          {isOverdue && <span className="task-details__overdue">Overdue</span>}
          {!isOverdue && "Task details"}
        </span>

        <div className="task-details__toolbar-actions">
          <button
            type="button"
            className="icon-button task-details__star"
            data-starred={task.isStarred}
            aria-pressed={task.isStarred}
            aria-label={task.isStarred ? "Unstar task" : "Star task"}
            title={task.isStarred ? "Unstar" : "Star"}
            onClick={() => onSaveChanges({ isStarred: !task.isStarred })}
          >
            <Star size={18} fill={task.isStarred ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Delete task"
            title="Delete task"
            onClick={onDelete}
          >
            <Trash2 size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Close details"
            title="Close (Esc)"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>
      </div>

      <div className="task-details__body">
        {/* ---------- Title ---------- */}
        <div className="task-details__title-row">
          <Checkbox
            checked={isCompleted}
            onChange={() => onSaveChanges({ status: isCompleted ? "PENDING" : "COMPLETED" })}
            label={isCompleted ? "Reopen task" : "Complete task"}
            priority={task.priority}
          />
          <div className="task-details__title-field">
            <textarea
              ref={resizeTextarea}
              className="task-details__title"
              data-completed={isCompleted}
              value={titleDraft}
              rows={1}
              maxLength={TITLE_MAX_LENGTH}
              onChange={(event) => {
                setTitleDraft(event.target.value);
                resizeTextarea(event.target);
              }}
              onBlur={saveTitle}
              onKeyDown={handleTitleKeyDown}
              aria-label="Task title"
              aria-invalid={titleError !== ""}
              aria-describedby={titleError ? "task-title-error" : undefined}
            />
            {titleError && (
              <p id="task-title-error" className="field-error">
                {titleError}
              </p>
            )}
          </div>
        </div>

        {/* ---------- Properties ---------- */}
        <div className="task-details__properties">
          <div className="task-details__property">
            <span className="field-label" id="details-status-label">Status</span>
            <SegmentedControl
              options={STATUS_CONTROL_OPTIONS}
              value={task.status}
              onChange={(newStatus) => onSaveChanges({ status: newStatus })}
              ariaLabel="Status"
              size="full"
            />
          </div>

          <div className="task-details__property">
            <span className="field-label">Priority</span>
            <SegmentedControl
              options={PRIORITY_CONTROL_OPTIONS}
              value={task.priority}
              onChange={(newPriority) => onSaveChanges({ priority: newPriority })}
              ariaLabel="Priority"
              size="full"
            />
          </div>

          <div className="task-details__property">
            <span className="field-label">Due date</span>
            <DueDateField
              value={task.dueDate}
              onChange={(newDueDate) => onSaveChanges({ dueDate: newDueDate })}
              now={now}
              idPrefix="details-due"
            />
          </div>

          <div className="task-details__property">
            <label className="field-label" htmlFor="details-category">
              Category
            </label>
            <select
              id="details-category"
              className="select"
              value={task.categoryId || ""}
              onChange={handleCategoryChange}
            >
              <option value="">No category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ---------- Description ---------- */}
        <div className="task-details__property">
          <label className="field-label" htmlFor="details-description">
            Description
          </label>
          <textarea
            id="details-description"
            className="textarea task-details__description"
            value={descriptionDraft}
            onChange={(event) => setDescriptionDraft(event.target.value)}
            onBlur={saveDescription}
            placeholder="Add notes, links or context…"
            rows={4}
            maxLength={DESCRIPTION_MAX_LENGTH}
          />
          {descriptionIsLong && (
            <p className="field-hint">
              {descriptionDraft.length} / {DESCRIPTION_MAX_LENGTH} characters
            </p>
          )}
        </div>

        {/* ---------- Subtasks ---------- */}
        <SubtaskList
          subtasks={task.subtasks}
          onCreate={onCreateSubtask}
          onToggle={onToggleSubtask}
          onRename={onRenameSubtask}
          onDelete={onDeleteSubtask}
        />

        {/* ---------- History ---------- */}
        <p className="task-details__history">
          Created {formatTimeAgo(task.createdAt, now)}
          {task.completedAt && ` · Completed ${formatTimeAgo(task.completedAt, now)}`}
          {!task.completedAt && ` · Updated ${formatTimeAgo(task.updatedAt, now)}`}
        </p>

        <button
          type="button"
          className="button button--danger-ghost task-details__delete"
          onClick={onDelete}
        >
          <Trash2 size={16} aria-hidden="true" />
          Delete task
        </button>
      </div>
    </div>
  );
}

export default TaskDetails;
