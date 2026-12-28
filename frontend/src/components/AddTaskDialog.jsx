import { useRef, useState } from "react";
import {
  CalendarCheck,
  CalendarDays,
  LoaderCircle,
  Plus,
  SunMedium,
  Sunrise,
  X,
} from "lucide-react";
import Modal from "./Modal.jsx";
import { useIsMounted } from "../hooks/useIsMounted.js";
import {
  MAX_DATE_KEY,
  MIN_DATE_KEY,
  addDaysToKey,
  buildDueDateIso,
  formatDueLabel,
  getDateKey,
  getTimeValue,
  hasSpecificTime,
  isUsableDateKey,
} from "../utils/dateUtils.js";
import { parseTaskText } from "../utils/parseTaskText.js";
import { getGroupLabel, getTaskGroupId } from "../utils/taskGroups.js";
import { TITLE_MAX_LENGTH } from "../utils/taskUtils.js";
import "./AddTaskDialog.css";

// Splits a saved due date into the parts used by the date and time fields.
function getPickedDate(dueDate) {
  const date = new Date(dueDate);
  return {
    dateKey: getDateKey(date),
    time: hasSpecificTime(dueDate) ? getTimeValue(date) : "",
  };
}

// The "New task" window (a bottom sheet on phones).
// draft: { title, dueDate } of a task that could not be added earlier, or null.
function AddTaskDialog({ isOpen, onClose, onCreate, defaultDateKey, now, draft = null }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="New task">
      {/* The form is created again each time the window opens, so no old text is left. */}
      <AddTaskForm
        onClose={onClose}
        onCreate={onCreate}
        defaultDateKey={draft ? "" : defaultDateKey}
        now={now}
        draft={draft}
      />
    </Modal>
  );
}

// The due date can come from three places. The first one that exists is used:
// 1. The user picked it with a button or date field ("pickedDate").
// 2. The user typed it, for example "tomorrow 5pm".
// 3. The view the dialog was opened from, for example Today ("fallbackDateKey").
function AddTaskForm({ onClose, onCreate, defaultDateKey, now, draft }) {
  const [text, setText] = useState(draft ? draft.title : "");
  // { dateKey, time } or null
  const [pickedDate, setPickedDate] = useState(() => {
    return draft?.dueDate ? getPickedDate(draft.dueDate) : null;
  });
  const [fallbackDateKey, setFallbackDateKey] = useState(defaultDateKey);
  // Becomes true when the user removes a date that was typed: its words stay in the title.
  // The date of a draft was already found earlier, so its title must stay as it is.
  const [isRecognitionOff, setIsRecognitionOff] = useState(draft !== null);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const titleRef = useRef(null);
  const isMountedRef = useIsMounted();

  const todayKey = getDateKey(now);
  const tomorrowKey = addDaysToKey(todayKey, 1);

  function readText(value) {
    if (isRecognitionOff) {
      return { title: value.trim(), dateKey: "", time: "" };
    }
    return parseTaskText(value, todayKey);
  }

  const typed = readText(text);

  let dateKey = typed.dateKey || fallbackDateKey;
  let time = typed.time;
  if (time && !dateKey) {
    // Only a time was typed ("Call mum 5pm"), so we assume today.
    dateKey = todayKey;
  }
  if (pickedDate) {
    dateKey = pickedDate.dateKey;
    time = pickedDate.time;
  }

  // null means "no due date". Half-typed years are ignored until they are complete.
  let dueDate = null;
  if (dateKey && isUsableDateKey(dateKey)) {
    dueDate = buildDueDateIso(dateKey, time);
  }

  // Where the new task will appear, for example "Tomorrow".
  const targetGroupId = getTaskGroupId({ status: "PENDING", dueDate }, now);

  function handleTextChange(event) {
    const newText = event.target.value;
    setText(newText);
    setErrorMessage("");

    if (newText === "") {
      setIsRecognitionOff(false);
    }

    // If a date was picked earlier and the user now types a new one, the newest wins.
    if (pickedDate) {
      const newTyped = readText(newText);
      const updatedDate = { ...pickedDate };
      if (newTyped.dateKey && newTyped.dateKey !== typed.dateKey) {
        updatedDate.dateKey = newTyped.dateKey;
      }
      if (newTyped.time && newTyped.time !== typed.time) {
        updatedDate.time = newTyped.time;
        updatedDate.dateKey = updatedDate.dateKey || todayKey;
      }
      setPickedDate(updatedDate);
    }
  }

  // Today and Tomorrow work like switches: pressing the active one removes the date.
  function handleShortcut(shortcutDateKey) {
    if (dateKey === shortcutDateKey) {
      handleRemoveDate();
      return;
    }
    setPickedDate({ dateKey: shortcutDateKey, time });
    titleRef.current.focus();
  }

  function handleDateChange(event) {
    const newDateKey = event.target.value;
    setPickedDate({ dateKey: newDateKey, time: newDateKey ? time : "" });
  }

  function handleTimeChange(event) {
    // A time needs a day, so use today when no date was chosen.
    setPickedDate({ dateKey: dateKey || todayKey, time: event.target.value });
  }

  function handleRemoveDate() {
    setPickedDate(null);
    setFallbackDateKey("");
    // A button or the current view can also have set the date. Then there are no typed words
    // to keep, and a date that the user types later is the newest choice.
    if (typed.dateKey || typed.time) {
      setIsRecognitionOff(true);
    }
    setIsDatePickerOpen(false);
    titleRef.current.focus();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    // Prevents creating the task twice when Enter is pressed quickly.
    if (isSubmitting) {
      return;
    }
    if (typed.title === "") {
      setErrorMessage("Give your task a name first.");
      titleRef.current.focus();
      return;
    }
    if (dateKey && !dueDate) {
      setErrorMessage("Please check the date.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    try {
      await onCreate({ title: typed.title, dueDate });
      // The user may have closed this window and opened a new one in the meantime.
      // Then this form is gone, and it must not close the new window.
      if (isMountedRef.current) {
        onClose();
      }
    } catch (error) {
      // Keep the window open with everything the user typed.
      setErrorMessage(error.message);
      setIsSubmitting(false);
    }
  }

  return (
    <form className="add-task" onSubmit={handleSubmit} noValidate>
      <input
        ref={titleRef}
        type="text"
        className="add-task__title"
        value={text}
        onChange={handleTextChange}
        placeholder="What needs doing?"
        maxLength={TITLE_MAX_LENGTH}
        aria-label="Task name"
        aria-invalid={errorMessage !== ""}
        aria-describedby={errorMessage ? "add-task-error" : undefined}
        autoComplete="off"
        enterKeyHint="done"
        dir="auto"
        data-autofocus
      />

      {dueDate && (
        <button
          type="button"
          className="add-task__preview"
          onClick={handleRemoveDate}
          aria-label={`Due ${formatDueLabel(dueDate, now)}. Remove the due date`}
          title="Remove the due date"
        >
          <CalendarCheck size={16} aria-hidden="true" />
          {formatDueLabel(dueDate, now)}
          <X size={16} aria-hidden="true" />
        </button>
      )}

      <div className="add-task__shortcuts">
        <button
          type="button"
          className="add-task__shortcut"
          aria-pressed={dateKey === todayKey}
          onClick={() => handleShortcut(todayKey)}
        >
          <SunMedium size={17} aria-hidden="true" />
          Today
        </button>
        <button
          type="button"
          className="add-task__shortcut"
          aria-pressed={dateKey === tomorrowKey}
          onClick={() => handleShortcut(tomorrowKey)}
        >
          <Sunrise size={17} aria-hidden="true" />
          Tomorrow
        </button>
        <button
          type="button"
          className="add-task__shortcut"
          aria-label="Choose date and time"
          title="Choose date and time"
          aria-expanded={isDatePickerOpen}
          onClick={() => setIsDatePickerOpen(!isDatePickerOpen)}
        >
          <CalendarDays size={17} aria-hidden="true" />
        </button>
      </div>

      {isDatePickerOpen && (
        <div className="add-task__dates">
          <label className="add-task__date-field">
            Date
            <input
              type="date"
              className="input"
              value={dateKey}
              min={MIN_DATE_KEY}
              max={MAX_DATE_KEY}
              onChange={handleDateChange}
            />
          </label>
          <label className="add-task__date-field">
            Time
            <input type="time" className="input" value={time} onChange={handleTimeChange} />
          </label>
        </div>
      )}

      {errorMessage && (
        <p id="add-task-error" className="error-message add-task__error" role="alert">
          {errorMessage}
        </p>
      )}

      <div className="add-task__footer">
        <span className="add-task__target">
          <span aria-hidden="true">→ </span>
          {getGroupLabel(targetGroupId)}
        </span>
        <button type="submit" className="button button--primary" disabled={isSubmitting}>
          {isSubmitting && <LoaderCircle size={18} className="spinner" aria-hidden="true" />}
          {!isSubmitting && <Plus size={18} aria-hidden="true" />}
          Add task
        </button>
      </div>
    </form>
  );
}

export default AddTaskDialog;
