import { CalendarDays, CalendarRange, Inbox, Menu, Star } from "lucide-react";
import "./BottomNav.css";

const NAV_ITEMS = [
  { view: "all", label: "Tasks", icon: Inbox },
  { view: "today", label: "Today", icon: CalendarDays },
  { view: "upcoming", label: "Upcoming", icon: CalendarRange },
  { view: "starred", label: "Starred", icon: Star },
];

// The tab bar at the bottom of the screen on phones.
// "Menu" opens the drawer with everything else (overdue, completed, categories, theme).
function BottomNav({ activeView, todayCount, onSelectView, onOpenMenu }) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeView === item.view;
        const showBadge = item.view === "today" && todayCount > 0;

        return (
          <button
            key={item.view}
            type="button"
            className="bottom-nav__item"
            data-active={isActive}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelectView(item.view)}
          >
            <span className="bottom-nav__icon">
              <Icon size={21} strokeWidth={isActive ? 2.25 : 1.9} aria-hidden="true" />
              {showBadge && <span className="bottom-nav__badge">{todayCount}</span>}
            </span>
            <span className="bottom-nav__label">{item.label}</span>
          </button>
        );
      })}

      <button type="button" className="bottom-nav__item" onClick={onOpenMenu}>
        <span className="bottom-nav__icon">
          <Menu size={21} strokeWidth={1.9} aria-hidden="true" />
        </span>
        <span className="bottom-nav__label">Menu</span>
      </button>
    </nav>
  );
}

export default BottomNav;
