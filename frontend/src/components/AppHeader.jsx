import { ArrowDownWideNarrow, Monitor, Moon, Search, Sun } from "lucide-react";
import Dropdown from "./Dropdown.jsx";
import { SORT_OPTIONS } from "../utils/taskUtils.js";
import "./AppHeader.css";

const THEME_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

// The top line: the TaskFlow name, search, sorting and theme.
function AppHeader({
  isSearchOpen,
  onToggleSearch,
  sortOption,
  onChangeSort,
  themePreference,
  resolvedTheme,
  onChangeTheme,
}) {
  let ThemeIcon = Moon;
  if (themePreference === "system") {
    ThemeIcon = Monitor;
  } else if (resolvedTheme === "dark") {
    ThemeIcon = Sun;
  }

  return (
    <header className="app-header">
      {/* A plain wordmark for now. The final logo will be added here later. */}
      <span className="app-header__wordmark">TaskFlow</span>

      <div className="app-header__actions">
        <button
          type="button"
          className="icon-button"
          aria-label="Search tasks"
          aria-expanded={isSearchOpen}
          title="Search tasks (/)"
          onClick={onToggleSearch}
        >
          <Search size={20} aria-hidden="true" />
        </button>

        <Dropdown
          buttonLabel="Sort tasks"
          buttonClassName="icon-button"
          buttonContent={<ArrowDownWideNarrow size={20} aria-hidden="true" />}
          heading="Sort each group by"
          items={SORT_OPTIONS}
          selectedValue={sortOption}
          onSelect={onChangeSort}
        />

        <span className="app-header__divider" />

        <Dropdown
          buttonLabel="Choose theme"
          buttonClassName="icon-button"
          buttonContent={<ThemeIcon size={20} aria-hidden="true" />}
          heading="Appearance"
          items={THEME_OPTIONS}
          selectedValue={themePreference}
          onSelect={onChangeTheme}
        />
      </div>
    </header>
  );
}

export default AppHeader;
