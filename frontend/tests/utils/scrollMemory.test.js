import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  getListStart,
  readScrollPosition,
  restoreScrollPosition,
  showTaskRow,
} from "../../src/utils/scrollMemory.js";

// jsdom has no layout, so the tests decide where every element is on the screen.
function placeElement(selector, { top, bottom }) {
  document.querySelector(selector).getBoundingClientRect = () => ({ top, bottom });
}

function setScrollY(value) {
  Object.defineProperty(window, "scrollY", { value, configurable: true, writable: true });
}

beforeEach(() => {
  document.body.innerHTML = `
    <div class="page">
      <div class="toolbar"></div>
      <ul>
        <li data-task-id="task-1"><button class="task-row__open">One</button></li>
        <li data-task-id="task-2"><button class="task-row__open">Two</button></li>
      </ul>
    </div>
  `;
  vi.spyOn(window, "scrollTo");
  vi.spyOn(window, "scrollBy");
});

afterEach(() => {
  document.body.innerHTML = "";
  setScrollY(0);
  vi.restoreAllMocks();
});

test("getListStart adds the scroll distance to the position on screen", () => {
  setScrollY(500);
  placeElement(".page", { top: -300 });

  expect(getListStart()).toBe(200);
});

describe("readScrollPosition", () => {
  test("near the top only the scroll distance is remembered", () => {
    setScrollY(200);
    placeElement(".page", { top: 0 });

    expect(readScrollPosition()).toEqual({ scrollY: 200, taskId: null, offset: 0 });
  });

  test("further down the first task below the toolbar is remembered", () => {
    setScrollY(500);
    placeElement(".page", { top: -300 });
    placeElement(".toolbar", { bottom: 60 });
    placeElement('[data-task-id="task-1"]', { top: 10, bottom: 60 }); // hidden behind the toolbar
    placeElement('[data-task-id="task-2"]', { top: 70, bottom: 120 });

    expect(readScrollPosition()).toEqual({ scrollY: 500, taskId: "task-2", offset: 10 });
  });
});

describe("restoreScrollPosition", () => {
  test("uses the fallback for a view that was never opened", () => {
    restoreScrollPosition(null, 150);

    expect(window.scrollTo).toHaveBeenCalledWith(0, 150);
    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  test("corrects the position when the remembered task has moved", () => {
    placeElement(".toolbar", { bottom: 60 });
    placeElement('[data-task-id="task-2"]', { top: 110, bottom: 160 });

    restoreScrollPosition({ scrollY: 500, taskId: "task-2", offset: 10 }, 0);

    // The task is now 50 below the toolbar and should be 10 below it.
    expect(window.scrollTo).toHaveBeenCalledWith(0, 500);
    expect(window.scrollBy).toHaveBeenCalledWith(0, 40);
  });

  test("still works when the remembered task is gone", () => {
    restoreScrollPosition({ scrollY: 500, taskId: "deleted-task", offset: 10 }, 0);

    expect(window.scrollTo).toHaveBeenCalledWith(0, 500);
    expect(window.scrollBy).not.toHaveBeenCalled();
  });
});

describe("showTaskRow", () => {
  test("scrolls to the task and focuses it", () => {
    const row = document.querySelector('[data-task-id="task-2"]');
    row.scrollIntoView = vi.fn();

    showTaskRow("task-2");

    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    expect(row.querySelector("button")).toHaveFocus();
  });

  test("does nothing for a task that is not on the page", () => {
    expect(() => showTaskRow("deleted-task")).not.toThrow();
  });
});
