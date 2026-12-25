import { Check } from "lucide-react";
import "./SaveIndicator.css";

// The small "Saving… / Saved" text at the top of the task details.
// status: "", "saving", "saved", "error" (can retry) or "refused".
function SaveIndicator({ status, onRetry }) {
  return (
    <span className="save-indicator" role="status">
      {status === "saving" && "Saving…"}
      {status === "saved" && (
        <>
          <Check size={14} aria-hidden="true" />
          Saved
        </>
      )}
      {status === "refused" && <span className="save-indicator__problem">Not saved</span>}
      {status === "error" && (
        <>
          <span className="save-indicator__problem">Not saved</span>
          <button type="button" className="save-indicator__retry" onClick={onRetry}>
            Retry
          </button>
        </>
      )}
    </span>
  );
}

export default SaveIndicator;
