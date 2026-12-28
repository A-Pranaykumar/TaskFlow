import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { LoaderCircle, Plus, X } from "lucide-react";
import Checkbox from "./Checkbox.jsx";
import { TITLE_MAX_LENGTH, getSubtaskProgress } from "../utils/taskUtils.js";
import "./SubtaskList.css";

// The checklist inside a task: add, tick, rename and delete small steps.
// actions: { create, toggle, rename, remove }. Each one throws an error when saving fails.
function SubtaskList({ subtasks, actions }) {
  const [newTitle, setNewTitle] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [editingSubtaskId, setEditingSubtaskId] = useState(null);
  const [editDraft, setEditDraft] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const shouldReduceMotion = useReducedMotion();

  const progress = getSubtaskProgress({ subtasks });

  // Runs one action and shows a message if it fails. Returns true when it worked.
  async function runAction(action) {
    setErrorMessage("");
    try {
      await action();
      return true;
    } catch (error) {
      // An uncertain error already explains that the subtask may have been saved.
      setErrorMessage(
        error.isUncertain ? error.message : `Couldn't save the subtask. ${error.message}`
      );
      return false;
    }
  }

  async function handleAdd(event) {
    event.preventDefault();
    const trimmedTitle = newTitle.trim();
    if (trimmedTitle === "" || isAdding) {
      return;
    }

    setIsAdding(true);
    const succeeded = await runAction(() => actions.create(trimmedTitle));
    setIsAdding(false);

    // Clear the field only when the subtask was really saved.
    if (succeeded) {
      setNewTitle("");
    }
  }

  function startEditing(subtask) {
    setEditingSubtaskId(subtask.id);
    setEditDraft(subtask.title);
  }

  async function finishEditing(subtask) {
    const trimmedTitle = editDraft.trim();

    // An empty or unchanged title needs no saving.
    if (trimmedTitle === "" || trimmedTitle === subtask.title) {
      setEditingSubtaskId(null);
      return;
    }

    // If saving fails, the field stays open so the new text isn't lost.
    const succeeded = await runAction(() => actions.rename(subtask, trimmedTitle));
    if (succeeded) {
      // Only close this field, not another one the user opened in the meantime.
      setEditingSubtaskId((currentId) => (currentId === subtask.id ? null : currentId));
    }
  }

  function handleEditKeyDown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      // Leaving the field saves it (see onBlur).
      event.currentTarget.blur();
    }
    if (event.key === "Escape") {
      // Cancel the rename without closing the whole panel.
      event.preventDefault();
      event.stopPropagation();
      setEditingSubtaskId(null);
    }
  }

  return (
    <section className="subtasks" aria-label="Subtasks">
      <div className="subtasks__header">
        <h3>Subtasks</h3>
        <span className="subtasks__count">
          {progress.completed}/{progress.total}
        </span>
      </div>

      {progress.total > 0 && (
        <div className="subtasks__meter" aria-hidden="true">
          <span className="subtasks__meter-fill" style={{ width: `${progress.percentage}%` }} />
        </div>
      )}

      <ul>
        <AnimatePresence initial={false}>
          {subtasks.map((subtask) => (
            <motion.li
              key={subtask.id}
              className="subtask"
              data-completed={subtask.isCompleted}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.18 }}
            >
              <div className="subtask__inner">
                <Checkbox
                  checked={subtask.isCompleted}
                  onChange={() => runAction(() => actions.toggle(subtask))}
                  label={subtask.title}
                />

                {editingSubtaskId === subtask.id && (
                  <input
                    className="input subtask__input"
                    value={editDraft}
                    onChange={(event) => setEditDraft(event.target.value)}
                    onBlur={() => finishEditing(subtask)}
                    onKeyDown={handleEditKeyDown}
                    maxLength={TITLE_MAX_LENGTH}
                    aria-label="Subtask name"
                    autoFocus
                  />
                )}

                {editingSubtaskId !== subtask.id && (
                  <button
                    type="button"
                    className="subtask__title"
                    onClick={() => startEditing(subtask)}
                    aria-label={`Rename subtask ${subtask.title}`}
                    title="Rename"
                    dir="auto"
                  >
                    {subtask.title}
                  </button>
                )}

                <button
                  type="button"
                  className="icon-button subtask__delete"
                  onClick={() => runAction(() => actions.remove(subtask))}
                  aria-label={`Delete subtask ${subtask.title}`}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      {errorMessage && (
        <p className="error-message" role="alert">
          {errorMessage}
        </p>
      )}

      <form className="subtasks__add" onSubmit={handleAdd}>
        <input
          className="subtasks__add-input"
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
          placeholder="Add a subtask…"
          maxLength={TITLE_MAX_LENGTH}
          aria-label="New subtask"
          autoComplete="off"
          enterKeyHint="done"
          readOnly={isAdding}
        />
        <button
          type="submit"
          className="icon-button subtasks__add-button"
          aria-label="Add subtask"
          disabled={isAdding}
        >
          {isAdding && <LoaderCircle size={18} className="spinner" aria-hidden="true" />}
          {!isAdding && <Plus size={20} aria-hidden="true" />}
        </button>
      </form>
    </section>
  );
}

export default SubtaskList;
