import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import Checkbox from "./Checkbox.jsx";
import { TITLE_MAX_LENGTH } from "../utils/taskUtils.js";
import "./SubtaskList.css";

// The checklist inside a task: add, tick, rename and delete small steps.
function SubtaskList({ subtasks, onCreate, onToggle, onRename, onDelete }) {
  const [newTitle, setNewTitle] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [editingSubtaskId, setEditingSubtaskId] = useState(null);
  const [editDraft, setEditDraft] = useState("");

  const completedCount = subtasks.filter((subtask) => subtask.isCompleted).length;
  let percentage = 0;
  if (subtasks.length > 0) {
    percentage = Math.round((completedCount / subtasks.length) * 100);
  }

  async function handleAddSubtask(event) {
    event.preventDefault();
    const trimmedTitle = newTitle.trim();
    if (trimmedTitle === "" || isAdding) {
      return;
    }

    setIsAdding(true);
    const succeeded = await onCreate(trimmedTitle);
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

  function finishEditing(subtask) {
    const trimmedTitle = editDraft.trim();
    setEditingSubtaskId(null);

    // An empty title is not allowed, so we simply keep the old one.
    if (trimmedTitle !== "" && trimmedTitle !== subtask.title) {
      onRename(subtask, trimmedTitle);
    }
  }

  function handleEditKeyDown(event, subtask) {
    if (event.key === "Enter") {
      event.preventDefault();
      finishEditing(subtask);
    }
    if (event.key === "Escape") {
      // Stop Escape from also closing the whole panel.
      event.stopPropagation();
      setEditingSubtaskId(null);
    }
  }

  return (
    <div className="subtasks">
      <div className="subtasks__header">
        <h3 className="subtasks__title">Subtasks</h3>
        {subtasks.length > 0 && (
          <span className="subtasks__count">
            {completedCount}/{subtasks.length}
          </span>
        )}
      </div>

      {subtasks.length > 0 && (
        <div
          className="subtasks__progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentage}
          aria-label="Subtask progress"
        >
          <motion.span
            className="subtasks__progress-fill"
            initial={false}
            animate={{ width: `${percentage}%` }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      )}

      <ul className="subtasks__list">
        <AnimatePresence initial={false}>
          {subtasks.map((subtask) => (
            <motion.li
              key={subtask.id}
              className="subtask"
              data-completed={subtask.isCompleted}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
            >
              <div className="subtask__inner">
                <Checkbox
                  shape="square"
                  checked={subtask.isCompleted}
                  onChange={() => onToggle(subtask)}
                  label={subtask.isCompleted ? `Mark "${subtask.title}" as not done` : `Mark "${subtask.title}" as done`}
                />

                {editingSubtaskId === subtask.id && (
                  <input
                    className="subtask__input"
                    value={editDraft}
                    onChange={(event) => setEditDraft(event.target.value)}
                    onBlur={() => finishEditing(subtask)}
                    onKeyDown={(event) => handleEditKeyDown(event, subtask)}
                    maxLength={TITLE_MAX_LENGTH}
                    aria-label="Subtask title"
                    autoFocus
                  />
                )}

                {editingSubtaskId !== subtask.id && (
                  <button
                    type="button"
                    className="subtask__title"
                    onClick={() => startEditing(subtask)}
                    title="Click to rename"
                  >
                    {subtask.title}
                  </button>
                )}

                <button
                  type="button"
                  className="icon-button icon-button--small subtask__delete"
                  onClick={() => onDelete(subtask)}
                  aria-label={`Delete subtask "${subtask.title}"`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      <form className="subtasks__add" onSubmit={handleAddSubtask}>
        {isAdding ? (
          <LoaderCircle size={16} className="spinner subtasks__add-icon" aria-hidden="true" />
        ) : (
          <Plus size={16} className="subtasks__add-icon" aria-hidden="true" />
        )}
        <input
          className="subtasks__add-input"
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
          placeholder="Add a subtask"
          maxLength={TITLE_MAX_LENGTH}
          aria-label="New subtask title"
          disabled={isAdding}
        />
        {newTitle.trim() !== "" && (
          <button type="submit" className="button button--secondary button--small" disabled={isAdding}>
            Add
          </button>
        )}
      </form>
    </div>
  );
}

export default SubtaskList;
