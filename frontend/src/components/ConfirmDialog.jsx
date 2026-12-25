import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import Modal from "./Modal.jsx";
import "./ConfirmDialog.css";

// Asks "Are you sure?" before something permanent, like deleting.
// dialog: { title, message, confirmLabel, onConfirm } or null when closed.
function ConfirmDialog({ dialog, onClose, isMobile }) {
  return (
    <Modal
      isOpen={dialog !== null}
      onClose={onClose}
      title={dialog ? dialog.title : ""}
      isMobile={isMobile}
      size="sm"
    >
      {dialog && <ConfirmContent dialog={dialog} onClose={onClose} />}
    </Modal>
  );
}

// Separate component so its "isWorking" state starts fresh every time it opens.
function ConfirmContent({ dialog, onClose }) {
  const [isWorking, setIsWorking] = useState(false);

  async function handleConfirm() {
    setIsWorking(true);
    const succeeded = await dialog.onConfirm();
    setIsWorking(false);
    if (succeeded) {
      onClose();
    }
  }

  return (
    <div className="confirm">
      <p className="confirm__message">{dialog.message}</p>

      <div className="confirm__actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={onClose}
          disabled={isWorking}
        >
          Cancel
        </button>
        <button
          type="button"
          className="button button--danger"
          onClick={handleConfirm}
          disabled={isWorking}
          autoFocus
        >
          {isWorking && <LoaderCircle size={16} className="spinner" aria-hidden="true" />}
          {dialog.confirmLabel}
        </button>
      </div>
    </div>
  );
}

export default ConfirmDialog;
