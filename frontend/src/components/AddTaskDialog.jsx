import { useState } from "react";
import { LoaderCircle, Star } from "lucide-react";
import Modal from "./Modal.jsx";
import SegmentedControl from "./SegmentedControl.jsx";
import DueDateField from "./DueDateField.jsx";
import {
  DESCRIPTION_MAX_LENGTH,
  PRIORITY_OPTIONS,
  TITLE_MAX_LENGTH,
} from "../utils/taskUtils.js";
import "./AddTaskDialog.css";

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

// The "Add task" dialog (a bottom sheet on phones).
function AddTaskDialog({ isOpen, onClose, onCreate, categories, defaults, now, isMobile }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="New task" isMobile={isMobile}>
      {/* The form only exists while open, so it starts empty every time. */}
      {isOpen && (
        <AddTaskForm
          onClose={onClose}
          onCreate={onCreate}
          categories={categories}
          defaults={defaults}
          now={now}
        />
      )}
    </Modal>
  );
}

function AddTaskForm({ onClose, onCreate, categories, defaults, now }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("MEDIUM");
  const [dueDate, setDueDate] = useState(defaults.dueDate);
  const [categoryId, setCategoryId] = useState(defaults.categoryId);
  const [isStarred, setIsStarred] = useState(defaults.isStarred);
  const [titleError, setTitleError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Checks the form before sending it. Returns true when everything is fine.
  function validateForm() {
    const trimmedTitle = title.trim();

    if (trimmedTitle === "") {
      setTitleError("Please give your task a title.");
      return false;
    }
    if (trimmedTitle.length > TITLE_MAX_LENGTH) {
      setTitleError(`Keep the title under ${TITLE_MAX_LENGTH} characters.`);
      return false;
    }

    setTitleError("");
    return true;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting || !validateForm()) {
      return;
    }

    // Only send fields that have a value; the backend fills in the rest.
    const taskData = {
      title: title.trim(),
      priority,
      isStarred,
      status: defaults.status,
    };

    const trimmedDescription = description.trim();
    if (trimmedDescription !== "") {
      taskData.description = trimmedDescription;
    }
    if (dueDate) {
      taskData.dueDate = dueDate;
    }
    if (categoryId) {
      taskData.categoryId = categoryId;
    }

    setIsSubmitting(true);
    setSubmitError("");

    try {
      await onCreate(taskData);
      onClose();
    } catch (error) {
      setSubmitError(error.message);
      setIsSubmitting(false);
    }
  }

  return (
    <form className="add-task" onSubmit={handleSubmit} noValidate>
      <div className="add-task__fields">
        <div>
          <label htmlFor="new-task-title" className="visually-hidden">
            Task title
          </label>
          <input
            id="new-task-title"
            className="input add-task__title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (titleError) {
                setTitleError("");
              }
            }}
            placeholder="What needs to be done?"
            maxLength={TITLE_MAX_LENGTH}
            aria-invalid={titleError !== ""}
            aria-describedby={titleError ? "new-task-title-error" : undefined}
            autoComplete="off"
            autoFocus
          />
          {titleError && (
            <p id="new-task-title-error" className="field-error">
              {titleError}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="new-task-description" className="visually-hidden">
            Description
          </label>
          <textarea
            id="new-task-description"
            className="textarea"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Description (optional)"
            rows={2}
            maxLength={DESCRIPTION_MAX_LENGTH}
          />
        </div>

        <div>
          <span className="field-label">Priority</span>
          <SegmentedControl
            options={PRIORITY_CONTROL_OPTIONS}
            value={priority}
            onChange={setPriority}
            ariaLabel="Priority"
            size="full"
          />
        </div>

        <div>
          <span className="field-label">Due date</span>
          <DueDateField value={dueDate} onChange={setDueDate} now={now} idPrefix="new-task-due" />
        </div>

        <div className="add-task__row">
          <div className="add-task__category">
            <label className="field-label" htmlFor="new-task-category">
              Category
            </label>
            <select
              id="new-task-category"
              className="select"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">No category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="button button--secondary add-task__star"
            data-starred={isStarred}
            aria-pressed={isStarred}
            onClick={() => setIsStarred(!isStarred)}
          >
            <Star size={16} fill={isStarred ? "currentColor" : "none"} aria-hidden="true" />
            {isStarred ? "Starred" : "Star"}
          </button>
        </div>

        {submitError && (
          <p className="add-task__submit-error" role="alert">
            {submitError}
          </p>
        )}
      </div>

      <div className="add-task__footer">
        <span className="add-task__hint">
          Press <kbd>Enter</kbd> to add
        </span>
        <div className="add-task__buttons">
          <button type="button" className="button button--secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary" disabled={isSubmitting}>
            {isSubmitting && <LoaderCircle size={16} className="spinner" aria-hidden="true" />}
            Add task
          </button>
        </div>
      </div>
    </form>
  );
}

export default AddTaskDialog;
