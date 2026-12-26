import "./Checkbox.css";

// The round check button used for tasks and subtasks.
// The button is larger than the visible circle, so it is easy to tap.
function Checkbox({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className="checkbox"
      onClick={onChange}
    >
      <span className="checkbox__circle">
        {/* pathLength="1" lets the CSS "draw" the check mark from 0 to 1. */}
        <svg
          className="checkbox__mark"
          viewBox="0 0 24 24"
          width="15"
          height="15"
          aria-hidden="true"
        >
          <path d="M20 6 9 17l-5-5" pathLength="1" />
        </svg>
      </span>
    </button>
  );
}

export default Checkbox;
