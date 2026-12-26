// This file runs before every test file.

// Adds readable checks such as toBeInTheDocument().
import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, vi } from "vitest";
import { resetCooldown, setSession } from "../src/api/api.js";
import { blockRequest, takeUnexpectedRequests } from "./helpers/mockApi.js";

// ------------------------------------------------------
// NETWORK SAFETY
// ------------------------------------------------------

// Replaces the browser's fetch(). Requests fail unless a test prepares an answer.
vi.stubGlobal("fetch", vi.fn(blockRequest));

// ------------------------------------------------------
// BROWSER FEATURES THAT JSDOM DOES NOT HAVE
// ------------------------------------------------------

// Simple versions of opening and closing a <dialog>.
window.HTMLDialogElement.prototype.showModal = function showModal() {
  this.open = true;
};
window.HTMLDialogElement.prototype.close = function close() {
  this.open = false;
};

// jsdom has no real layout, so there is nothing to scroll.
window.scrollTo = () => {};
window.scrollBy = () => {};
window.Element.prototype.scrollIntoView = () => {};

// jsdom has no layout, so nothing ever changes its size.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
  }
);

// Finish all animations immediately, so tests don't have to wait for them.
MotionGlobalConfig.skipAnimations = true;

// ------------------------------------------------------
// AFTER EACH TEST
// ------------------------------------------------------

afterEach(() => {
  // Remove the rendered components and saved preferences.
  cleanup();
  window.localStorage.clear();
  // A waiting time after "too many requests" must not block the next test.
  resetCooldown();
  // Nobody is signed in when the next test starts.
  setSession(null);

  // The app catches network errors, which could hide a forgotten answer.
  // So we check here and fail the test if an unprepared request was made.
  const unexpectedRequests = takeUnexpectedRequests();
  if (unexpectedRequests.length > 0) {
    throw new Error(`Requests without a prepared answer: ${unexpectedRequests.join(", ")}`);
  }
});
