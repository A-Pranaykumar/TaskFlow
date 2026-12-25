// Small wrappers around localStorage.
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

export const STORAGE_KEYS = {
  theme: "taskflow-theme",
  sidebarCollapsed: "taskflow-sidebar-collapsed",
  layoutMode: "taskflow-layout-mode",
  userName: "taskflow-user-name",
};
