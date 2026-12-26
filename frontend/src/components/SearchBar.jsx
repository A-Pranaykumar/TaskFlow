import { Search, X } from "lucide-react";
import { getGroupLabel } from "../utils/taskGroups.js";
import "./SearchBar.css";

// Searches inside the current view while the user types.
function SearchBar({ searchText, onChange, onClose, activeView, inputRef }) {
  let placeholder = "Search all tasks…";
  if (activeView !== "all") {
    placeholder = `Search in ${getGroupLabel(activeView)}…`;
  }

  return (
    <div className="search-bar" role="search">
      <Search className="search-bar__icon" size={20} aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        className="search-bar__input"
        value={searchText}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label="Search tasks"
        enterKeyHint="search"
        autoComplete="off"
        autoFocus
      />
      <button type="button" className="icon-button" onClick={onClose} aria-label="Close search">
        <X size={20} aria-hidden="true" />
      </button>
    </div>
  );
}

export default SearchBar;
