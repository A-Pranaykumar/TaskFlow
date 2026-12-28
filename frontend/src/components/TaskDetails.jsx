import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  CircleCheck,
  Clock3,
  Flag,
  Pencil,
  Plus,
  Tag,
  Trash2,
  Undo2,
} from "lucide-react";
import SubtaskList from "./SubtaskList.jsx";
import {
  MAX_DATE_KEY,
  MIN_DATE_KEY,
  buildDueDateIso,
  getDateKey,
  getTimeValue,
  hasSpecificTime,
  isUsableDateKey,
} from "../utils/dateUtils.js";
import {
  DESCRIPTION_MAX_LENGTH,
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  TITLE_MAX_LENGTH,
  isTaskCompleted,
} from "../utils/taskUtils.js";
import "./TaskDetails.css";

// Wait until the user stops typing for this long before saving (in milliseconds).
const TYPING_DELAY = 600;

// The user has not changed the title since entering the field.
const NO_TITLE_EDIT = { time: 0, wasErasing: false };

function getSavedDate(task) {
  return task.dueDate ? getDateKey(new Date(task.dueDate)) : "";
}

function getSavedTime(task) {
  if (task.dueDate && hasSpecificTime(task.dueDate)) {
    return getTimeValue(new Date(task.dueDate));
  }
  return "";
}

// The due date that belongs to the two fields. undefined: the date is not complete yet.
function getDraftDueDate(dateDraft, timeDraft) {
  if (dateDraft === "") {
    return null;
  }
  return isUsableDateKey(dateDraft) ? buildDueDateIso(dateDraft, timeDraft) : undefined;
}

// The content of the task details panel. Every change is saved automatically.
//
// Text and date fields keep a local "draft", so an answer from the server
// can never change the text while the user is still typing.
// Every edit is immediately part of "task". So when "task" gets a value that differs from
// the draft, it came from another device, and the draft must follow. Otherwise the next
// letter would save the old text again.
function TaskDetails({
  task,
  categories,
  now,
  errorMessage,
  refusalCount = 0,
  onSave,
  onRestoreTitle,
  onToggleComplete,
  onDelete,
  onCreateCategory,
  onEditCategory,
  subtaskActions,
}) {
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [descriptionDraft, setDescriptionDraft] = useState(task.description || "");
  const [dateDraft, setDateDraft] = useState(() => getSavedDate(task));
  const [timeDraft, setTimeDraft] = useState(() => getSavedTime(task));
  const [seenRefusalCount, setSeenRefusalCount] = useState(refusalCount);
  const [seenTask, setSeenTask] = useState(task);
  // The last complete title. It returns when the user erases everything.
  const [completeTitle, setCompleteTitle] = useState(task.title);
  const titleRef = useRef(null);
  const lastTitleEditRef = useRef(NO_TITLE_EDIT);

  const isCompleted = isTaskCompleted(task);
  const isTitleEmpty = titleDraft.trim() === "";

  // The server refused a change, so the task went back to its last saved version.
  // Show that version in the fields too. Newer edits are already part of "task".
  if (refusalCount !== seenRefusalCount) {
    setSeenRefusalCount(refusalCount);
    setTitleDraft(task.title);
    setDescriptionDraft(task.description || "");
    setDateDraft(getSavedDate(task));
    setTimeDraft(getSavedTime(task));
  }

  // The task changed. Fields that already show the new value stay as they are.
  if (task !== seenTask) {
    setSeenTask(task);

    if (task.title !== seenTask.title && task.title !== titleDraft.trim()) {
      setCompleteTitle(task.title);
      // An empty field stays empty until the user types a name or leaves it.
      if (!isTitleEmpty) {
        setTitleDraft(task.title);
      }
    }

    const draftDescription = descriptionDraft.trim() || null;
    if (task.description !== seenTask.description && task.description !== draftDescription) {
      setDescriptionDraft(task.description || "");
    }

    const draftDueDate = getDraftDueDate(dateDraft, timeDraft);
    const isDateComplete = draftDueDate !== undefined;
    if (task.dueDate !== seenTask.dueDate && isDateComplete && task.dueDate !== draftDueDate) {
      setDateDraft(getSavedDate(task));
      setTimeDraft(getSavedTime(task));
    }
  }

  // Grow the title field with its text, so long titles never need a scrollbar.
  useEffect(() => {
    const textarea = titleRef.current;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [titleDraft]);

  // While erasing "Buy milk", the titles "Buy mil" and "B" are only steps in between.
  // A title is complete when the user stopped there, and did not reach it by erasing.
  // Returns the last complete title.
  function rememberCompleteTitle(newTitle, inputType = "") {
    const lastEdit = lastTitleEditRef.current;
    const hasPaused = Date.now() - lastEdit.time >= TYPING_DELAY;
    let lastCompleteTitle = completeTitle;
    if (!isTitleEmpty && hasPaused && !lastEdit.wasErasing) {
      lastCompleteTitle = titleDraft.trim();
      setCompleteTitle(lastCompleteTitle);
    }

    lastTitleEditRef.current = {
      time: Date.now(),
      wasErasing: titleDraft.startsWith(newTitle) || inputType.startsWith("delete"),
    };
    return lastCompleteTitle;
  }

  function handleTitleChange(event) {
    // A title is always one line, even when text with line breaks is pasted.
    const newTitle = event.target.value.replace(/\s*\n\s*/g, " ");
    const lastCompleteTitle = rememberCompleteTitle(newTitle, event.nativeEvent.inputType);
    setTitleDraft(newTitle);

    if (newTitle.trim() !== "") {
      onSave({ title: newTitle.trim() }, TYPING_DELAY);
    } else if (task.title !== lastCompleteTitle) {
      // A half-erased title is waiting to be saved, or was saved already. Undo that.
      onRestoreTitle(lastCompleteTitle, TYPING_DELAY);
    }
  }

  function handleTitleKeyDown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
    }
  }

  function handleTitleBlur() {
    // A task can't exist without a title, so put the last complete one back.
    if (isTitleEmpty) {
      setTitleDraft(completeTitle);
    }
    lastTitleEditRef.current = NO_TITLE_EDIT;
  }

  function handleDescriptionChange(event) {
    const newDescription = event.target.value;
    setDescriptionDraft(newDescription);
    // The backend stores "no description" as null.
    onSave({ description: newDescription.trim() || null }, TYPING_DELAY);
  }

  function handleDateChange(event) {
    const newDateKey = event.target.value;
    setDateDraft(newDateKey);

    if (newDateKey === "") {
      onSave({ dueDate: null }, TYPING_DELAY);
    } else if (isUsableDateKey(newDateKey)) {
      onSave({ dueDate: buildDueDateIso(newDateKey, timeDraft) }, TYPING_DELAY);
    }
  }

  function handleDateBlur() {
    // An unfinished date was never saved, so show the real one again.
    if (dateDraft !== "" && !isUsableDateKey(dateDraft)) {
      setDateDraft(getSavedDate(task));
      setTimeDraft(getSavedTime(task));
    }
    if (dateDraft === "") {
      setTimeDraft("");
    }
  }

  function handleTimeChange(event) {
    const newTime = event.target.value;
    // A time needs a day, so use today when there is no date yet.
    const newDateKey = isUsableDateKey(dateDraft) ? dateDraft : getDateKey(now);

    setTimeDraft(newTime);
    setDateDraft(newDateKey);
    onSave({ dueDate: buildDueDateIso(newDateKey, newTime) }, TYPING_DELAY);
  }

  return (
    <div className="task-details">
      <textarea
        ref={titleRef}
        className="task-details__title"
        value={titleDraft}
        rows={1}
        maxLength={TITLE_MAX_LENGTH}
        onChange={handleTitleChange}
        onKeyDown={handleTitleKeyDown}
        onBlur={handleTitleBlur}
        aria-label="Task name"
        aria-invalid={isTitleEmpty}
        dir="auto"
      />
      {isTitleEmpty && (
        <p className="field-error" role="alert">
          A task needs a name.
        </p>
      )}

      {errorMessage && (
        <p className="error-message" role="alert">
          {errorMessage}
        </p>
      )}

      {/* ---------- Properties ---------- */}
      <label className="task-details__property">
        <span className="task-details__label">
          <CircleCheck size={18} aria-hidden="true" />
          Status
        </span>
        <select
          className="task-details__value"
          value={task.status}
          onChange={(event) => onSave({ status: event.target.value })}
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <label className="task-details__property">
        <span className="task-details__label">
          <CalendarDays size={18} aria-hidden="true" />
          Due date
        </span>
        <input
          type="date"
          className="task-details__value"
          value={dateDraft}
          min={MIN_DATE_KEY}
          max={MAX_DATE_KEY}
          onChange={handleDateChange}
          onBlur={handleDateBlur}
        />
      </label>

      <label className="task-details__property">
        <span className="task-details__label">
          <Clock3 size={18} aria-hidden="true" />
          Time
        </span>
        <input
          type="time"
          className="task-details__value"
          value={dateDraft === "" ? "" : timeDraft}
          onChange={handleTimeChange}
        />
      </label>

      <label className="task-details__property">
        <span className="task-details__label">
          <Flag size={18} aria-hidden="true" />
          Priority
        </span>
        <select
          className="task-details__value"
          value={task.priority}
          onChange={(event) => onSave({ priority: event.target.value })}
        >
          {PRIORITY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <div className="task-details__property">
        <label className="task-details__label" htmlFor="details-category">
          <Tag size={18} aria-hidden="true" />
          Category
        </label>
        <div className="task-details__category">
          <select
            id="details-category"
            className="task-details__value"
            value={task.categoryId || ""}
            onChange={(event) => onSave({ categoryId: event.target.value || null })}
          >
            <option value="">No category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>

          {task.category && (
            <button
              type="button"
              className="icon-button"
              aria-label={`Edit category ${task.category.name}`}
              title="Edit category"
              onClick={() => onEditCategory(task.category)}
            >
              <Pencil size={16} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="icon-button"
            aria-label="New category"
            title="New category"
            onClick={onCreateCategory}
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* ---------- Description ---------- */}
      <label className="task-details__section-title" htmlFor="details-description">
        Description
      </label>
      <textarea
        id="details-description"
        className="textarea task-details__description"
        value={descriptionDraft}
        onChange={handleDescriptionChange}
        placeholder="Add a note…"
        maxLength={DESCRIPTION_MAX_LENGTH}
        dir="auto"
      />

      {/* ---------- Subtasks ---------- */}
      <SubtaskList subtasks={task.subtasks} actions={subtaskActions} />

      {/* ---------- Buttons ---------- */}
      <div className="task-details__footer">
        <button type="button" className="button button--danger-ghost" onClick={onDelete}>
          <Trash2 size={19} aria-hidden="true" />
          Delete
        </button>
        <button type="button" className="button button--primary" onClick={onToggleComplete}>
          {isCompleted && <Undo2 size={18} aria-hidden="true" />}
          {!isCompleted && <Check size={18} aria-hidden="true" />}
          {isCompleted ? "Reopen" : "Complete"}
        </button>
      </div>
    </div>
  );
}

export default TaskDetails;
