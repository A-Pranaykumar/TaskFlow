import { X } from "lucide-react";
import {
  addDaysToKey,
  buildDueDateIso,
  getDateKey,
  getTimeValue,
  getWeekDateKeys,
  hasSpecificTime,
} from "../utils/dateUtils.js";
import "./DueDateField.css";

// Picks a due date (required) and a time (optional).
// value is an ISO string from the backend, or null when there is no due date.
// onChange receives a new ISO string with timezone, or null to remove the date.
function DueDateField({ value, onChange, now, idPrefix }) {
  // Split the saved moment into the India date and time shown in the inputs.
  let dateKey = "";
  let timeValue = "";
  if (value) {
    dateKey = getDateKey(new Date(value));
    if (hasSpecificTime(value)) {
      timeValue = getTimeValue(new Date(value));
    }
  }

  const todayKey = getDateKey(now);
  const tomorrowKey = addDaysToKey(todayKey, 1);
  // "Next week" means next Monday.
  const nextWeekKey = getWeekDateKeys(addDaysToKey(todayKey, 7))[0];

  const presets = [
    { label: "Today", dateKey: todayKey },
    { label: "Tomorrow", dateKey: tomorrowKey },
    { label: "Next week", dateKey: nextWeekKey },
  ];

  function handleDateChange(newDateKey) {
    if (!newDateKey) {
      onChange(null);
      return;
    }
    onChange(buildDueDateIso(newDateKey, timeValue));
  }

  function handleTimeChange(newTimeValue) {
    // An empty time keeps the date and means "any time that day".
    onChange(buildDueDateIso(dateKey, newTimeValue));
  }

  return (
    <div className="due-date-field">
      <div className="due-date-field__presets">
        {presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className="due-date-field__preset"
            aria-pressed={dateKey === preset.dateKey}
            onClick={() => handleDateChange(preset.dateKey)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="due-date-field__inputs">
        <input
          id={`${idPrefix}-date`}
          type="date"
          className="input due-date-field__date"
          value={dateKey}
          onChange={(event) => handleDateChange(event.target.value)}
          aria-label="Due date"
        />
        <input
          id={`${idPrefix}-time`}
          type="time"
          className="input due-date-field__time"
          value={timeValue}
          onChange={(event) => handleTimeChange(event.target.value)}
          disabled={!dateKey}
          aria-label="Due time (optional)"
          title={dateKey ? "Optional time" : "Pick a date first"}
        />
        {value && (
          <button
            type="button"
            className="icon-button"
            onClick={() => onChange(null)}
            aria-label="Remove due date"
            title="Remove due date"
          >
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

export default DueDateField;
