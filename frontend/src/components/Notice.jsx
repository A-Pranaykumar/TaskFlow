import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import "./Notice.css";

const VISIBLE_TIME = 6500;

// A short message inside the toolbar, such as "Added to Tomorrow · View · Undo".
//
// type:       "success" or "error"
// actions:    [{ label, onClick }]
// onTimeout:  called when the message has been visible long enough.
//             Leave it out for messages that must stay until they are solved.
function Notice({ type = "success", message, detail, actions = [], onTimeout }) {
  const [isPaused, setIsPaused] = useState(false);
  const Icon = type === "error" ? CircleAlert : CircleCheck;

  // The timer pauses while the user points at the message or tabs to its buttons.
  useEffect(() => {
    if (isPaused || !onTimeout) {
      return undefined;
    }
    const timerId = window.setTimeout(onTimeout, VISIBLE_TIME);
    return () => window.clearTimeout(timerId);
  }, [isPaused, onTimeout]);

  return (
    <div
      className={`notice notice--${type}`}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <Icon className="notice__icon" size={19} aria-hidden="true" />

      <div className="notice__text">
        <strong>{message}</strong>
        {detail && (
          <span className="notice__detail" dir="auto">
            {detail}
          </span>
        )}
      </div>

      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          className="notice__action"
          onClick={action.onClick}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}

export default Notice;
