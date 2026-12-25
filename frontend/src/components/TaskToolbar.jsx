import { List, Plus, Search, SquareKanban, X } from "lucide-react";
import SegmentedControl from "./SegmentedControl.jsx";
import { PRIORITY_OPTIONS, SORT_OPTIONS, STATUS_OPTIONS } from "../utils/taskUtils.js";
import { formatDateKey } from "../utils/dateUtils.js";
import "./TaskToolbar.css";

const LAYOUT_OPTIONS = [
  { value: "list", label: "List view", icon: List },
  { value: "kanban", label: "Board view", icon: SquareKanban },
];

// The bar above the tasks: title, count, search, filters, sorting and view switch.
function TaskToolbar({
  title,
  categoryColor,
  taskCount,
  isLoading,
  searchText,
  onSearchChange,
  searchInputRef,
  statusFilter,
  onStatusFilterChange,
  showStatusFilter,
  priorityFilter,
  onPriorityFilterChange,
  sortOption,
  onSortOptionChange,
  layoutMode,
  onLayoutModeChange,
  selectedDateKey,
  onClearDate,
  hasActiveFilters,
  onClearFilters,
  onAddTask,
  isMobile,
}) {
  let countText = `${taskCount} tasks`;
  if (taskCount === 1) {
    countText = "1 task";
  }

  return (
    <div className="task-toolbar">
      {/* ---------- Row 1: title and main actions ---------- */}
      <div className="task-toolbar__top">
        <div className="task-toolbar__heading">
          {categoryColor && (
            <span
              className="color-dot task-toolbar__category-dot"
              style={{ background: categoryColor }}
              aria-hidden="true"
            />
          )}
          <h2 className="task-toolbar__title">{title}</h2>
          {!isLoading && <span className="task-toolbar__count">{countText}</span>}
        </div>

        <div className="task-toolbar__actions">
          <SegmentedControl
            options={LAYOUT_OPTIONS}
            value={layoutMode}
            onChange={onLayoutModeChange}
            ariaLabel="Layout"
            iconOnly
          />
          {!isMobile && (
            <button type="button" className="button button--primary" onClick={onAddTask}>
              <Plus size={17} strokeWidth={2.25} aria-hidden="true" />
              Add task
            </button>
          )}
        </div>
      </div>

      {/* ---------- Row 2: search, filters and sorting ---------- */}
      <div className="task-toolbar__filters">
        <div className="search-field">
          <Search className="search-field__icon" size={16} aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            className="input search-field__input"
            placeholder="Search tasks"
            value={searchText}
            onChange={(event) => onSearchChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onSearchChange("");
                event.currentTarget.blur();
              }
            }}
            aria-label="Search tasks by title or description"
            maxLength={200}
          />
          {searchText && (
            <button
              type="button"
              className="search-field__clear"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
          {!searchText && !isMobile && <kbd className="search-field__kbd">/</kbd>}
        </div>

        <div className="task-toolbar__selects">
          {showStatusFilter && (
            <select
              className="select task-toolbar__select"
              value={statusFilter}
              onChange={(event) => onStatusFilterChange(event.target.value)}
              aria-label="Filter by status"
              data-active={statusFilter !== ""}
            >
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}

          <select
            className="select task-toolbar__select"
            value={priorityFilter}
            onChange={(event) => onPriorityFilterChange(event.target.value)}
            aria-label="Filter by priority"
            data-active={priorityFilter !== ""}
          >
            <option value="">All priorities</option>
            {PRIORITY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <select
            className="select task-toolbar__select"
            value={sortOption}
            onChange={(event) => onSortOptionChange(event.target.value)}
            aria-label="Sort tasks"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                Sort: {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ---------- Row 3: active filter chips ---------- */}
      {(selectedDateKey || hasActiveFilters) && (
        <div className="task-toolbar__chips">
          {selectedDateKey && (
            <button type="button" className="filter-chip" onClick={onClearDate}>
              Due {formatDateKey(selectedDateKey, "EEE, d MMM")}
              <X size={13} aria-hidden="true" />
              <span className="visually-hidden">Remove date filter</span>
            </button>
          )}
          {hasActiveFilters && (
            <button type="button" className="button button--ghost button--small" onClick={onClearFilters}>
              Clear all filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default TaskToolbar;
