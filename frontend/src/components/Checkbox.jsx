import { motion } from "motion/react";
import "./Checkbox.css";

// A round check button used for tasks (and a square one for subtasks).
// The ring color shows the task's priority, like a quiet hint.
function Checkbox({ checked, onChange, label, priority = "MEDIUM", shape = "round" }) {
  function handleClick(event) {
    // Stop the click from also opening the task underneath.
    event.stopPropagation();
    onChange();
  }

  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`checkbox checkbox--${shape} checkbox--${priority.toLowerCase()}`}
      onClick={handleClick}
      whileTap={{ scale: 0.85 }}
    >
      <motion.span
        className="checkbox__box"
        initial={false}
        animate={checked ? { scale: [1, 1.18, 1] } : { scale: 1 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <motion.path
            d="M4 8.4l2.6 2.6L12 5.6"
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          />
        </svg>
      </motion.span>
    </motion.button>
  );
}

export default Checkbox;
