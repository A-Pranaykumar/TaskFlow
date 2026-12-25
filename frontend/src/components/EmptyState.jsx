import { motion } from "motion/react";
import "./EmptyState.css";

// A friendly message for empty lists and errors, with an optional action button.
// action: { label, onClick, icon? }
function EmptyState({ icon: Icon, title, message, action, tone = "neutral" }) {
  const ActionIcon = action ? action.icon : null;

  return (
    <motion.div
      className={`empty-state empty-state--${tone}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
    >
      {Icon && (
        <span className="empty-state__icon" aria-hidden="true">
          <Icon size={22} strokeWidth={1.75} />
        </span>
      )}
      <h3 className="empty-state__title">{title}</h3>
      {message && <p className="empty-state__message">{message}</p>}

      {action && (
        <button type="button" className="button button--secondary" onClick={action.onClick}>
          {ActionIcon && <ActionIcon size={16} aria-hidden="true" />}
          {action.label}
        </button>
      )}
    </motion.div>
  );
}

export default EmptyState;
