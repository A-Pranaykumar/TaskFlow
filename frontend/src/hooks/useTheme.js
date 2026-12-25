import { useEffect, useState } from "react";
import { readStorage, writeStorage, STORAGE_KEYS } from "../utils/storage.js";

const THEME_COLORS = {
  light: "#FAF8F5",
  dark: "#161514",
};

function getSavedPreference() {
  const savedPreference = readStorage(STORAGE_KEYS.theme);
  if (savedPreference === "light" || savedPreference === "dark") {
    return savedPreference;
  }
  return "system";
}

// Manages light / dark / system theme.
// - themePreference: what the user chose ("light", "dark" or "system")
// - resolvedTheme:   what is actually shown ("light" or "dark")
export function useTheme() {
  const [themePreference, setThemePreference] = useState(getSavedPreference);
  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches
  );

  // Follow the operating system when it switches between light and dark.
  useEffect(() => {
    const mediaQueryList = window.matchMedia("(prefers-color-scheme: dark)");

    function handleChange(event) {
      setSystemPrefersDark(event.matches);
    }

    mediaQueryList.addEventListener("change", handleChange);
    return () => mediaQueryList.removeEventListener("change", handleChange);
  }, []);

  let resolvedTheme = themePreference;
  if (themePreference === "system") {
    resolvedTheme = systemPrefersDark ? "dark" : "light";
  }

  // Apply the theme to <html data-theme="..."> so the CSS variables switch.
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", THEME_COLORS[resolvedTheme]);
    }
  }, [resolvedTheme]);

  function changeTheme(newPreference) {
    // Briefly enable colour transitions so the switch fades instead of flashing.
    const root = document.documentElement;
    root.classList.add("theme-changing");
    window.setTimeout(() => root.classList.remove("theme-changing"), 300);

    writeStorage(STORAGE_KEYS.theme, newPreference);
    setThemePreference(newPreference);
  }

  return { themePreference, resolvedTheme, changeTheme };
}
