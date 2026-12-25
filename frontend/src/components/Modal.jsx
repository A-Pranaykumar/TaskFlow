import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { X } from "lucide-react";
import "./Modal.css";

// Dialogs can open on top of each other (for example "Delete?" over "Edit category").
// This list remembers the open ones in order, so that:
// - only the top dialog reacts to Escape
// - page scrolling is locked while ANY dialog is open, and unlocked after the last one closes
const openModalStack = [];

// A dialog that appears in the center on desktop
// and slides up as a bottom sheet on mobile.
// The sheet can be closed by dragging its handle down.
function Modal({
  isOpen,
  onClose,
  title,
  children,
  isMobile,
  size = "md",
  showHeader = true,
}) {
  const dragControls = useDragControls();
  const previouslyFocusedElement = useRef(null);

  // The parent creates a new onClose function on every render.
  // Keeping the latest one in a ref lets the effect below run only when
  // the dialog opens or closes, instead of after every render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // While open: close on Escape, stop the page behind from scrolling,
  // and return keyboard focus to where it was once the dialog closes.
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    previouslyFocusedElement.current = document.activeElement;

    // A unique object that stands for this dialog in the stack.
    const modalEntry = {};
    openModalStack.push(modalEntry);
    document.body.style.overflow = "hidden";

    function handleKeyDown(event) {
      const isTopModal = openModalStack[openModalStack.length - 1] === modalEntry;
      if (event.key === "Escape" && isTopModal) {
        onCloseRef.current();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      openModalStack.splice(openModalStack.indexOf(modalEntry), 1);
      if (openModalStack.length === 0) {
        document.body.style.overflow = "";
      }
      window.removeEventListener("keydown", handleKeyDown);
      const elementToFocus = previouslyFocusedElement.current;
      if (elementToFocus && typeof elementToFocus.focus === "function") {
        elementToFocus.focus();
      }
    };
  }, [isOpen]);

  // Close the bottom sheet when it is dragged down far or fast enough.
  function handleDragEnd(event, info) {
    if (info.offset.y > 120 || info.velocity.y > 600) {
      onClose();
    }
  }

  let panelAnimation = {
    initial: { opacity: 0, scale: 0.97, y: 8 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.97, y: 8 },
    transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
  };

  if (isMobile) {
    panelAnimation = {
      initial: { y: "100%" },
      animate: { y: 0 },
      exit: { y: "100%" },
      transition: { type: "spring", damping: 34, stiffness: 380 },
    };
  }

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className={`modal-layer ${isMobile ? "modal-layer--sheet" : "modal-layer--center"}`}>
          <motion.div
            className="modal-backdrop"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          />

          <motion.div
            className={`modal modal--${size}`}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={panelAnimation.initial}
            animate={panelAnimation.animate}
            exit={panelAnimation.exit}
            transition={panelAnimation.transition}
            drag={isMobile ? "y" : false}
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={handleDragEnd}
          >
            {isMobile && (
              <div
                className="modal__handle-area"
                onPointerDown={(event) => dragControls.start(event)}
                aria-hidden="true"
              >
                <span className="modal__handle" />
              </div>
            )}

            {showHeader && (
              <div className="modal__header">
                <h2 className="modal__title">{title}</h2>
                <button
                  type="button"
                  className="icon-button"
                  onClick={onClose}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
            )}

            <div className="modal__body">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export default Modal;
