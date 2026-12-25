import { ChevronDown, Plus } from "lucide-react";
import Dropdown from "./Dropdown.jsx";
import { TASK_GROUPS, getGroupLabel } from "../utils/taskGroups.js";
import "./ViewToolbar.css";

const MORE_VIEW_IDS = ["tomorrow", "upcoming", "noDate", "overdue"];

// The bar that stays at the top while scrolling: views and "Add task".
// children: the search field and messages, shown below the buttons.
function ViewToolbar({ activeView, onSelectView, groupCounts, onAddTask, canAddTask, children }) {
  const moreItems = MORE_VIEW_IDS.map((groupId) => {
    const group = TASK_GROUPS.find((item) => item.id === groupId);
    return { value: group.id, label: group.label, icon: group.icon, count: groupCounts[group.id] };
  });
  const isMoreActive = MORE_VIEW_IDS.includes(activeView);
  const moreLabel = isMoreActive
    ? `More task groups, showing ${getGroupLabel(activeView)}`
    : "More task groups";

  return (
    <div className="toolbar">
      <nav className="toolbar__row" aria-label="Task views">
        <button
          type="button"
          className="toolbar__view"
          aria-pressed={activeView === "all"}
          onClick={() => onSelectView("all")}
        >
          <span>
            All<span className="toolbar__wide-text"> tasks</span>
          </span>
        </button>
        <button
          type="button"
          className="toolbar__view"
          aria-pressed={activeView === "today"}
          onClick={() => onSelectView("today")}
        >
          Today
        </button>
        <button
          type="button"
          className="toolbar__view"
          aria-pressed={activeView === "completed"}
          onClick={() => onSelectView("completed")}
        >
          Completed
        </button>

        <Dropdown
          buttonLabel={moreLabel}
          buttonClassName={`toolbar__view toolbar__more ${isMoreActive ? "toolbar__more--active" : ""}`}
          buttonContent={
            <>
              <span className="toolbar__wide-text">More</span>
              <ChevronDown size={17} aria-hidden="true" />
            </>
          }
          items={moreItems}
          selectedValue={activeView}
          onSelect={onSelectView}
        />

        <button
          type="button"
          className="button button--primary toolbar__add"
          onClick={onAddTask}
          disabled={!canAddTask}
          aria-label="Add task"
          title="Add task (N)"
        >
          <Plus size={20} aria-hidden="true" />
          <span className="toolbar__wide-text">Add task</span>
        </button>
      </nav>

      {children}
    </div>
  );
}

export default ViewToolbar;
