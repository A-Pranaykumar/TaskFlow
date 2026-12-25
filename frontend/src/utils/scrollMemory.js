// Helpers that remember where the user was in a long list.
//
// We save the scroll distance AND the first visible task. If tasks above it are
// added or completed in the meantime, the same task still ends up in the same place.

function getToolbarBottom() {
  return document.querySelector(".toolbar").getBoundingClientRect().bottom;
}

function findTaskRow(taskId) {
  return document.querySelector(`[data-task-id="${taskId}"]`);
}

// The scroll distance at which the toolbar reaches the top of the screen.
export function getListStart() {
  const page = document.querySelector(".page");
  return page.getBoundingClientRect().top + window.scrollY;
}

export function readScrollPosition() {
  const position = { scrollY: window.scrollY, taskId: null, offset: 0 };

  // Near the top of the page the plain scroll distance is enough.
  if (window.scrollY <= getListStart()) {
    return position;
  }

  const toolbarBottom = getToolbarBottom();
  for (const row of document.querySelectorAll("[data-task-id]")) {
    const rowBox = row.getBoundingClientRect();
    if (rowBox.bottom > toolbarBottom) {
      position.taskId = row.dataset.taskId;
      position.offset = rowBox.top - toolbarBottom;
      break;
    }
  }

  return position;
}

// position is null for a view that was not opened before.
export function restoreScrollPosition(position, fallbackScrollY) {
  if (!position) {
    window.scrollTo(0, fallbackScrollY);
    return;
  }

  window.scrollTo(0, position.scrollY);

  const row = position.taskId ? findTaskRow(position.taskId) : null;
  if (row) {
    const currentOffset = row.getBoundingClientRect().top - getToolbarBottom();
    window.scrollBy(0, currentOffset - position.offset);
  }
}

// Scrolls to one task and moves keyboard focus to it.
export function showTaskRow(taskId) {
  const row = findTaskRow(taskId);
  if (row) {
    row.scrollIntoView({ block: "center" });
    row.querySelector(".task-row__open").focus({ preventScroll: true });
  }
}
