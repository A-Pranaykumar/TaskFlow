// Small wrappers around localStorage.
// Only UI preferences are stored here. Tasks always live in the database.
// localStorage can throw (for example in some private browsing modes),
// so we catch errors and fall back to a default value instead of crashing.

export function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Saving a preference is nice to have, so a failure is safe to ignore.
  }
}

// Reads an object that was saved as JSON text.
// Returns null when nothing (or something unreadable) is stored.
export function readStoredObject(key) {
  try {
    const value = JSON.parse(readStorage(key));
    return typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

export const STORAGE_KEYS = {
  theme: "taskflow-theme",
  sortOption: "taskflow-sort-option",
  collapsedGroups: "taskflow-collapsed-groups",
};
