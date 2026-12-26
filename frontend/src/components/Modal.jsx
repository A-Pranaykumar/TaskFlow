import { useEffect, useLayoutEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useMediaQuery } from "../hooks/useMediaQuery.js";
import "./Modal.css";

const PHONE_MEDIA_QUERY = "(max-width: 600px)";

// Where the window starts before it slides into place.
const CENTER_START = { opacity: 0, y: -8, scale: 0.98 };
const PANEL_START = { opacity: 0, x: "12%" };
const SHEET_START = { opacity: 0, y: "14%" };
const VISIBLE = { opacity: 1, x: 0, y: 0, scale: 1 };

// A window on top of the page.
// variant "center": a small window in the middle.
// variant "panel":  a tall panel on the right side.
// On phones both become a sheet at the bottom of the screen.
//
// isCloseDisabled: true while something important is running, such as deleting.
//
// AnimatePresence keeps the window on screen until its closing animation is done.
function Modal({
  isOpen,
  onClose,
  title,
  headerExtra,
  variant = "center",
  isCloseDisabled = false,
  children,
}) {
  return (
    <AnimatePresence>
      {isOpen && (
        <ModalWindow
          key="modal-window"
          onClose={onClose}
          title={title}
          headerExtra={headerExtra}
          variant={variant}
          isCloseDisabled={isCloseDisabled}
        >
          {children}
        </ModalWindow>
      )}
    </AnimatePresence>
  );
}

function ModalWindow({ onClose, title, headerExtra, variant, isCloseDisabled, children }) {
  const dialogRef = useRef(null);
  const isPhone = useMediaQuery(PHONE_MEDIA_QUERY);

  // The browser's own <dialog> gives us important things for free:
  // Tab stays inside the window, the page behind can't be clicked, and
  // focus returns to the previous element after closing.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();

    // Mark a field with data-autofocus to start typing there immediately.
    const firstField = dialog.querySelector("[data-autofocus]");
    if (firstField) {
      firstField.focus({ preventScroll: true });
    }

    return () => dialog.close();
  }, []);

  // Phones: when the on-screen keyboard opens, shrink the window to the
  // part of the screen that is still visible, so no button hides behind it.
  useEffect(() => {
    const dialog = dialogRef.current;
    const viewport = window.visualViewport;
    if (!viewport) {
      return undefined;
    }

    function fitToVisibleArea() {
      // Don't react when the user zooms in with two fingers.
      if (viewport.scale > 1.01) {
        return;
      }
      dialog.style.top = `${viewport.offsetTop}px`;
      dialog.style.height = `${viewport.height}px`;
    }

    viewport.addEventListener("resize", fitToVisibleArea);
    viewport.addEventListener("scroll", fitToVisibleArea);
    return () => {
      viewport.removeEventListener("resize", fitToVisibleArea);
      viewport.removeEventListener("scroll", fitToVisibleArea);
    };
  }, []);

  // Every way for the user to close the window goes through this function.
  function requestClose() {
    if (!isCloseDisabled) {
      onClose();
    }
  }

  // Escape: let React close the window, so the closing animation can play.
  function handleCancel(event) {
    event.preventDefault();
    requestClose();
  }

  // Safety net: some browsers close the dialog themselves when Escape is pressed twice.
  function handleNativeClose() {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) {
      return;
    }
    if (isCloseDisabled) {
      dialog.showModal();
    } else {
      onClose();
    }
  }

  let startPosition = CENTER_START;
  if (isPhone) {
    startPosition = SHEET_START;
  } else if (variant === "panel") {
    startPosition = PANEL_START;
  }

  return (
    <dialog
      ref={dialogRef}
      className={`modal modal--${variant}`}
      aria-label={title}
      onCancel={handleCancel}
      onClose={handleNativeClose}
    >
      <motion.div
        className="modal__backdrop"
        onClick={requestClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
      />

      <motion.div
        className="modal__window"
        initial={startPosition}
        animate={VISIBLE}
        exit={startPosition}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="modal__header">
          <h2 className="modal__title">{title}</h2>
          {headerExtra}
          <button
            type="button"
            className="icon-button modal__close"
            onClick={requestClose}
            disabled={isCloseDisabled}
            aria-label="Close"
            title="Close (Esc)"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {children}
      </motion.div>
    </dialog>
  );
}

export default Modal;
