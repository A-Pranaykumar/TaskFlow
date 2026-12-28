import { act } from "@testing-library/react";
import { vi } from "vitest";

// Acts as if the user leaves this browser tab (false) or returns to it (true).
export function setTabVisible(isVisible) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(isVisible ? "visible" : "hidden");
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}
