import { useState } from "react";
import { Plus, RotateCw, WifiOff } from "lucide-react";
import TaskCard from "./TaskCard.jsx";
import EmptyState from "./EmptyState.jsx";
import { STATUS_OPTIONS } from "../utils/taskUtils.js";
import "./KanbanBoard.css";

// The board view: one column per status.
// Drag a card into another column to change its status (mouse and trackpad).
// On touch screens, open a task and change its status in the editor.
function KanbanBoard({
  tasks,
  isLoading,
  error,
  onRetry,
  now,
  selectedTaskId,
  onOpenTask,
  onToggleComplete,
  onToggleStar,
  onChangeStatus,
  onAddTaskWithStatus,
}) {
  const [draggedTaskId, setDraggedTaskId] = useState(null);
  const [dropTargetStatus, setDropTargetStatus] = useState(null);

  if (error) {
    return (
      <EmptyState
        icon={WifiOff}
        tone="error"
        title="Couldn't load your tasks"
        message={error}
        action={{ label: "Try again", onClick: onRetry, icon: RotateCw }}
      />
    );
  }

  function handleDragOver(event, status) {
    // preventDefault tells the browser this column accepts drops.
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (dropTargetStatus !== status) {
      setDropTargetStatus(status);
    }
  }

  function handleDragLeave(event) {
    // Ignore "leave" events caused by moving over a card inside the same column.
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setDropTargetStatus(null);
    }
  }

  function handleDrop(event, status) {
    event.preventDefault();
    const taskId = event.dataTransfer.getData("text/plain");
    setDropTargetStatus(null);
    setDraggedTaskId(null);

    const droppedTask = tasks.find((task) => task.id === taskId);
    if (droppedTask && droppedTask.status !== status) {
      onChangeStatus(droppedTask, status);
    }
  }

  return (
    <div className="kanban" onDragEnd={() => setDraggedTaskId(null)}>
      {STATUS_OPTIONS.map((statusOption) => {
        const columnTasks = tasks.filter((task) => task.status === statusOption.value);
        const isDropTarget = dropTargetStatus === statusOption.value && draggedTaskId !== null;

        return (
          <section
            key={statusOption.value}
            className={`kanban__column kanban__column--${statusOption.value.toLowerCase()}`}
            data-drop-target={isDropTarget}
            aria-label={`${statusOption.label} column`}
            onDragOver={(event) => handleDragOver(event, statusOption.value)}
            onDragLeave={handleDragLeave}
            onDrop={(event) => handleDrop(event, statusOption.value)}
          >
            <header className="kanban__column-header">
              <span className="kanban__status-dot" aria-hidden="true" />
              <h3 className="kanban__column-title">{statusOption.label}</h3>
              {!isLoading && <span className="kanban__column-count">{columnTasks.length}</span>}
              <button
                type="button"
                className="icon-button icon-button--small kanban__add"
                onClick={() => onAddTaskWithStatus(statusOption.value)}
                aria-label={`Add task to ${statusOption.label}`}
                title={`Add task to ${statusOption.label}`}
              >
                <Plus size={15} />
              </button>
            </header>

            <div className="kanban__cards">
              {isLoading && (
                <>
                  <div className="skeleton kanban__skeleton-card" />
                  <div className="skeleton kanban__skeleton-card" />
                </>
              )}

              {!isLoading &&
                columnTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    now={now}
                    isSelected={task.id === selectedTaskId}
                    onOpen={onOpenTask}
                    onToggleComplete={onToggleComplete}
                    onToggleStar={onToggleStar}
                    onDragStart={setDraggedTaskId}
                  />
                ))}

              {!isLoading && columnTasks.length === 0 && (
                <p className="kanban__empty">
                  {draggedTaskId ? "Drop here" : "No tasks"}
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export default KanbanBoard;
