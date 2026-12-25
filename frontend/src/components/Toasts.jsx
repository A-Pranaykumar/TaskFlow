import { AnimatePresence, motion } from "motion/react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import "./Toasts.css";

const TOAST_ICONS = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
};

// Small notifications in the corner. Each toast: { id, message, type, action? }
function Toasts({ toasts, onDismiss }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon = TOAST_ICONS[toast.type] || Info;

          function handleActionClick() {
            toast.action.onClick();
            onDismiss(toast.id);
          }

          return (
            <motion.div
              key={toast.id}
              layout
              className={`toast toast--${toast.type}`}
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <Icon className="toast__icon" size={17} aria-hidden="true" />
              <p className="toast__message">{toast.message}</p>

              {toast.action && (
                <button type="button" className="toast__action" onClick={handleActionClick}>
                  {toast.action.label}
                </button>
              )}

              <button
                type="button"
                className="toast__close"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export default Toasts;
