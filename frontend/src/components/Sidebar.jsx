import {
  CalendarDays,
  CalendarRange,
  CircleAlert,
  CircleCheckBig,
  Inbox,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Star,
  Sun,
  X,
} from "lucide-react";
import Logo from "./Logo.jsx";
import SegmentedControl from "./SegmentedControl.jsx";
import "./Sidebar.css";

const VIEW_ITEMS = [
  { view: "all", label: "All tasks", icon: Inbox },
  { view: "today", label: "Today", icon: CalendarDays },
  { view: "upcoming", label: "Upcoming", icon: CalendarRange },
  { view: "starred", label: "Starred", icon: Star },
  { view: "overdue", label: "Overdue", icon: CircleAlert },
  { view: "completed", label: "Completed", icon: CircleCheckBig },
];

const THEME_OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

// The left navigation. Used in two places:
// - variant "desktop": always visible, can collapse to a narrow icon rail
// - variant "drawer":  slides in from the left on phones
function Sidebar({
  variant,
  isCollapsed,
  onToggleCollapse,
  onClose,
  activeView,
  activeCategoryId,
  counts,
  categories,
  onSelectView,
  onAddTask,
  onSearch,
  onCreateCategory,
  onEditCategory,
  themePreference,
  onChangeTheme,
}) {
  // Only the desktop sidebar can be collapsed.
  const isRail = variant === "desktop" && isCollapsed;

  // In the rail there is no room for 3 buttons, so one button cycles the theme.
  function cycleTheme() {
    const currentIndex = THEME_OPTIONS.findIndex((option) => option.value === themePreference);
    const nextOption = THEME_OPTIONS[(currentIndex + 1) % THEME_OPTIONS.length];
    onChangeTheme(nextOption.value);
  }

  const currentThemeOption =
    THEME_OPTIONS.find((option) => option.value === themePreference) || THEME_OPTIONS[2];
  const CurrentThemeIcon = currentThemeOption.icon;

  return (
    <aside
      className={`sidebar sidebar--${variant}`}
      data-collapsed={isRail}
      aria-label="Main navigation"
    >
      {/* ---------- Brand ---------- */}
      <div className="sidebar__header">
        <Logo showWordmark={!isRail} />

        {variant === "desktop" && (
          <button
            type="button"
            className="icon-button sidebar__collapse-button"
            onClick={onToggleCollapse}
            aria-label={isRail ? "Expand sidebar" : "Collapse sidebar"}
            title={isRail ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isRail ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        )}

        {variant === "drawer" && (
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close menu">
            <X size={20} />
          </button>
        )}
      </div>

      {/* ---------- Quick actions ---------- */}
      <div className="sidebar__actions">
        <button
          type="button"
          className="sidebar__add-button"
          onClick={onAddTask}
          title={isRail ? "Add task (N)" : undefined}
        >
          <Plus size={18} strokeWidth={2.25} aria-hidden="true" />
          <span className="sidebar__label">Add task</span>
          {variant === "desktop" && <kbd className="sidebar__kbd">N</kbd>}
        </button>

        <button
          type="button"
          className="sidebar__item"
          onClick={onSearch}
          title={isRail ? "Search (/)" : undefined}
        >
          <Search size={17} aria-hidden="true" />
          <span className="sidebar__label">Search</span>
          {variant === "desktop" && <kbd className="sidebar__kbd">/</kbd>}
        </button>
      </div>

      <div className="sidebar__scroll">
        {/* ---------- Views ---------- */}
        <nav aria-label="Task views">
          <ul className="sidebar__list">
            {VIEW_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.view;
              const count = counts[item.view];
              const isOverdueWithTasks = item.view === "overdue" && count > 0;

              return (
                <li key={item.view}>
                  <button
                    type="button"
                    className="sidebar__item"
                    data-active={isActive}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => onSelectView(item.view)}
                    title={isRail ? item.label : undefined}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span className="sidebar__label">{item.label}</span>
                    {count > 0 && (
                      <span
                        className="sidebar__count"
                        data-alert={isOverdueWithTasks}
                        aria-label={`${count} tasks`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* ---------- Categories ---------- */}
        <section className="sidebar__section" aria-labelledby="sidebar-categories-heading">
          <div className="sidebar__section-header">
            <h2 id="sidebar-categories-heading" className="sidebar__section-title">
              Categories
            </h2>
            <button
              type="button"
              className="icon-button icon-button--small"
              onClick={onCreateCategory}
              aria-label="Create category"
              title="Create category"
            >
              <Plus size={15} />
            </button>
          </div>

          {categories.length === 0 && !isRail && (
            <button type="button" className="sidebar__empty" onClick={onCreateCategory}>
              Group tasks by creating your first category
            </button>
          )}

          <ul className="sidebar__list">
            {categories.map((category) => {
              const isActive = activeView === "category" && activeCategoryId === category.id;
              const count = counts.byCategory[category.id] || 0;

              return (
                <li key={category.id} className="sidebar__category">
                  <button
                    type="button"
                    className="sidebar__item"
                    data-active={isActive}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => onSelectView("category", category.id)}
                    title={isRail ? category.name : undefined}
                  >
                    <span className="sidebar__category-icon" aria-hidden="true">
                      <span className="color-dot" style={{ background: category.color }} />
                    </span>
                    <span className="sidebar__label">{category.name}</span>
                    {count > 0 && <span className="sidebar__count">{count}</span>}
                  </button>

                  {!isRail && (
                    <button
                      type="button"
                      className="icon-button icon-button--small sidebar__edit-button"
                      onClick={() => onEditCategory(category)}
                      aria-label={`Edit category ${category.name}`}
                      title="Edit category"
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* ---------- Theme ---------- */}
      <div className="sidebar__footer">
        {isRail && (
          <button
            type="button"
            className="icon-button"
            onClick={cycleTheme}
            aria-label={`Theme: ${currentThemeOption.label}. Click to change.`}
            title={`Theme: ${currentThemeOption.label}`}
          >
            <CurrentThemeIcon size={18} />
          </button>
        )}

        {!isRail && (
          <SegmentedControl
            options={THEME_OPTIONS}
            value={themePreference}
            onChange={onChangeTheme}
            ariaLabel="Color theme"
            size="sm"
          />
        )}
      </div>
    </aside>
  );
}

export default Sidebar;
