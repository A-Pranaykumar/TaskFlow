import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown } from "lucide-react";
import TaskRow from "./TaskRow.jsx";
import "./TaskGroup.css";

// One group, such as "Today", with its heading and tasks.
// canCollapse is false when only this group is on screen.
function TaskGroup({
  group,
  tasks,
  canCollapse,
  isCollapsed,
  onToggleCollapse,
  now,
  highlightedTaskId,
  onOpenTask,
  onToggleComplete,
}) {
  const shouldReduceMotion = useReducedMotion();
  const transition = { duration: shouldReduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] };
  const Icon = group.icon;
  const isExpanded = !canCollapse || !isCollapsed;

  const headingContent = (
    <>
      <Icon className="task-group__icon" size={21} aria-hidden="true" />
      {group.label}
      <span className="task-group__count">{tasks.length}</span>
      <span className="task-group__line" />
    </>
  );

  return (
    // The whole group folds away when its last task leaves.
    <motion.section
      className="task-group"
      aria-label={group.label}
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={transition}
    >
      <h2 className="task-group__heading">
        {canCollapse && (
          <button
            type="button"
            className="task-group__toggle"
            aria-expanded={isExpanded}
            onClick={() => onToggleCollapse(group.id)}
          >
            {headingContent}
            <ChevronDown className="task-group__chevron" size={19} aria-hidden="true" />
          </button>
        )}
        {!canCollapse && <span className="task-group__toggle">{headingContent}</span>}
      </h2>

      {/* initial={false}: only animate changes, not the first appearance. */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            key="tasks"
            className="task-group__body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={transition}
          >
            <ul>
              <AnimatePresence initial={false}>
                {tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    groupId={group.id}
                    now={now}
                    isHighlighted={task.id === highlightedTaskId}
                    onOpen={onOpenTask}
                    onToggleComplete={onToggleComplete}
                  />
                ))}
              </AnimatePresence>
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

export default TaskGroup;
