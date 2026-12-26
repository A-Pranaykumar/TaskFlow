import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useTheme } from "../../src/hooks/useTheme.js";
import { STORAGE_KEYS } from "../../src/utils/storage.js";
import { mockMatchMedia } from "../helpers/mockMatchMedia.js";

const DARK_MODE = "(prefers-color-scheme: dark)";
const root = document.documentElement;
let media;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  media = mockMatchMedia();
  document.head.innerHTML = '<meta name="theme-color" content="">';
});

afterEach(() => {
  vi.useRealTimers();
  document.head.innerHTML = "";
  root.classList.remove("theme-changing");
  delete root.dataset.theme;
});

test("follows the operating system by default, also when it changes", () => {
  const { result } = renderHook(() => useTheme());
  expect(result.current.themePreference).toBe("system");
  expect(root.dataset.theme).toBe("light");

  act(() => media.setMatches(DARK_MODE, true));

  expect(result.current.themePreference).toBe("system");
  expect(result.current.resolvedTheme).toBe("dark");
  expect(root.dataset.theme).toBe("dark");
});

test("applies and remembers the user's choice", () => {
  const { result } = renderHook(() => useTheme());

  act(() => result.current.changeTheme("dark"));

  expect(result.current.resolvedTheme).toBe("dark");
  expect(root.dataset.theme).toBe("dark");
  expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute("content", "#20252D");
  expect(localStorage.getItem(STORAGE_KEYS.theme)).toBe("dark");
});

test("uses the saved choice instead of the operating system", () => {
  localStorage.setItem(STORAGE_KEYS.theme, "light");
  media.setMatches(DARK_MODE, true);

  const { result } = renderHook(() => useTheme());

  expect(result.current.themePreference).toBe("light");
  expect(result.current.resolvedTheme).toBe("light");
});

test("ignores an unknown saved value", () => {
  localStorage.setItem(STORAGE_KEYS.theme, "purple");

  const { result } = renderHook(() => useTheme());

  expect(result.current.themePreference).toBe("system");
});

test("the fade between themes is only active for a moment", () => {
  const { result } = renderHook(() => useTheme());

  act(() => result.current.changeTheme("dark"));
  expect(root).toHaveClass("theme-changing");

  vi.advanceTimersByTime(300);
  expect(root).not.toHaveClass("theme-changing");
});

test("stops listening to the operating system after unmounting", () => {
  const { unmount } = renderHook(() => useTheme());
  expect(media.countListeners(DARK_MODE)).toBe(1);

  unmount();

  expect(media.countListeners(DARK_MODE)).toBe(0);
});
