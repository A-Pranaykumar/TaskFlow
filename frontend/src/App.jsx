import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { MotionConfig } from "motion/react";

import { useTaskData } from "./hooks/useTaskData.js";
import { useTheme } from "./hooks/useTheme.js";
import { useLeaveWarning } from "./hooks/useLeaveWarning.js";
import { STORAGE_KEYS, readStorage, readStoredObject, writeStorage } from "./utils/storage.js";
import { addDaysToKey, getDateKey } from "./utils/dateUtils.js";
import { getGroupLabel, getTaskGroupId, groupTasks } from "./utils/taskGroups.js";
import {
  SORT_OPTIONS,
  doesTaskMatchSearch,
  getTodayProgress,
  isTaskCompleted,
  sortTasks,
} from "./utils/taskUtils.js";
import {
  getListStart,
  readScrollPosition,
  restoreScrollPosition,
  showTaskRow,
} from "./utils/scrollMemory.js";

import AppHeader from "./components/AppHeader.jsx";
import TodayBanner from "./components/TodayBanner.jsx";
import ViewToolbar from "./components/ViewToolbar.jsx";
import SearchBar from "./components/SearchBar.jsx";
import Notice from "./components/Notice.jsx";
import TaskList from "./components/TaskList.jsx";
import Modal from "./components/Modal.jsx";
import TaskDetails from "./components/TaskDetails.jsx";
import SaveIndicator from "./components/SaveIndicator.jsx";
import AddTaskDialog from "./components/AddTaskDialog.jsx";
import CategoryDialog from "./components/CategoryDialog.jsx";
import ConfirmDialog from "./components/ConfirmDialog.jsx";
import "./App.css";

const HIGHLIGHT_TIME = 2400;

function getSavedSortOption() {
  const savedValue = readStorage(STORAGE_KEYS.sortOption);
  const isValid = SORT_OPTIONS.some((option) => option.value === savedValue);
  return isValid ? savedValue : "dueTime";
}

// Never says that a change failed when the server may have saved it after all.
function getWasNot(error) {
  return error.isUncertain ? "may not have been" : "was not";
}

// The message for a new task that could not be added.
function getFailedTaskMessage(failedTask, tasks) {
  // Without a clear answer, the server may have added it.
  const isInList = tasks.some((task) => task.title === failedTask.title);
  if (failedTask.isUncertain && isInList) {
    return `"${failedTask.title}" may already be in your list.`;
  }
  return `"${failedTask.title}" ${getWasNot(failedTask)} added.`;
}

// user: { id, email, name }. The app shows only the tasks of this user.
// signInCount: see useTaskData.
// onSignOut: throws an error when signing out did not work.
function App({ user, signInCount, onSignOut }) {
  // ======================================================
  // STATE
  // ======================================================
  const data = useTaskData(signInCount);
  const { tasks, categories } = data;
  const { themePreference, resolvedTheme, changeTheme } = useTheme();

  // The current time. It ticks every minute, so tasks move to
  // "Overdue" or "Today" even when the app stays open.
  const [now, setNow] = useState(() => new Date());

  // "all" or the ID of a group, such as "today" or "completed".
  const [activeView, setActiveView] = useState("all");
  const [sortOption, setSortOption] = useState(getSavedSortOption);

  // Which groups are folded, for example { completed: true }.
  const [collapsedGroups, setCollapsedGroups] = useState(() => {
    return readStoredObject(STORAGE_KEYS.collapsedGroups) || { completed: true };
  });
  // While searching, folding a group is temporary and not remembered.
  const [searchCollapsedGroups, setSearchCollapsedGroups] = useState({});

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [highlightedTaskId, setHighlightedTaskId] = useState(null);
  // openCount goes up each time a window opens. It is used as the window's key,
  // so React always starts with a new, empty form.
  const [addTaskDialog, setAddTaskDialog] = useState({ isOpen: false, openCount: 0, draft: null });
  // New tasks that could not be added:
  // [{ id, title, dueDate, errorMessage, isUncertain, isSending }].
  // They stay on the page until the user adds or discards them.
  const [failedTasks, setFailedTasks] = useState([]);
  // They are not stored anywhere else, so leaving the page would lose them.
  useLeaveWarning(failedTasks.length > 0);
  const [categoryDialog, setCategoryDialog] = useState({
    isOpen: false,
    category: null,
    openCount: 0,
  });
  const [confirmDialog, setConfirmDialog] = useState(null);

  // The message in the toolbar: { id, type, message, detail, actions } or null.
  const [notice, setNotice] = useState(null);
  const closeNotice = useCallback(() => setNotice(null), []);

  const searchInputRef = useRef(null);
  // The last scroll position of each view: { all: {...}, completed: {...} }.
  const scrollPositionsRef = useRef({});

  // ======================================================
  // VALUES CALCULATED FROM STATE
  // ======================================================
  const isReady = data.loadStatus === "ready";
  const isSearching = searchText.trim() !== "";

  let matchingTasks = tasks;
  if (isSearching) {
    matchingTasks = tasks.filter((task) => doesTaskMatchSearch(task, searchText));
  }
  const tasksByGroup = groupTasks(sortTasks(matchingTasks, sortOption), now);

  // The numbers in the "More" menu always count all tasks, also while searching.
  const allTasksByGroup = groupTasks(tasks, now);
  const groupCounts = {};
  for (const groupId of Object.keys(allTasksByGroup)) {
    groupCounts[groupId] = allTasksByGroup[groupId].length;
  }

  const selectedTask = tasks.find((task) => task.id === selectedTaskId) || null;
  const visibleFailedTasks = failedTasks.filter((task) => !task.isSending);
  const hasFailedSaves = Object.values(data.saveStatuses).includes("error");

  // Explains why edits are not saved yet.
  let unsavedDetail =
    "The server has not confirmed them. Check your connection. Your edits are kept on this page.";
  const waitReason = data.rateLimitMessage || data.accessMessage;
  if (waitReason) {
    unsavedDetail = `${waitReason} Your edits are kept on this page.`;
  }

  // The message inside the task details, which cover the page.
  let detailsMessage = data.refusedMessage;
  if (!detailsMessage && waitReason && data.saveStatuses[selectedTaskId] === "error") {
    detailsMessage = unsavedDetail;
  }

  // Adding a task from "Today" or "Tomorrow" suggests that day.
  const todayKey = getDateKey(now);
  let defaultDateKey = "";
  if (activeView === "today") {
    defaultDateKey = todayKey;
  } else if (activeView === "tomorrow") {
    defaultDateKey = addDaysToKey(todayKey, 1);
  }

  // ======================================================
  // SMALL HELPERS
  // ======================================================

  function showNotice(newNotice) {
    // A new id makes React create a fresh message with a fresh timer.
    setNotice({ id: Date.now(), ...newNotice });
  }

  // Runs a change that a window asked for. The window shows an error itself, but the user
  // may have closed it before the answer arrived. So the error is shown on the page as well.
  // getFailureMessage receives the error and returns the message.
  async function runWithNotice(action, getFailureMessage) {
    try {
      return await action();
    } catch (error) {
      showNotice({ type: "error", message: getFailureMessage(error), detail: error.message });
      throw error;
    }
  }

  function expandGroup(groupId) {
    setCollapsedGroups((current) => ({ ...current, [groupId]: false }));
  }

  function handleToggleGroup(groupId) {
    function toggle(current) {
      return { ...current, [groupId]: !current[groupId] };
    }

    if (isSearching) {
      setSearchCollapsedGroups(toggle);
    } else {
      setCollapsedGroups(toggle);
    }
  }

  function handleChangeSort(newSortOption) {
    setSortOption(newSortOption);
    writeStorage(STORAGE_KEYS.sortOption, newSortOption);
  }

  // ======================================================
  // SWITCHING VIEWS
  // ======================================================

  // Opens another view and returns to the place where the user left it.
  // taskIdToShow is optional: it scrolls to that task and highlights it.
  function handleSelectView(newView, taskIdToShow = null) {
    // A view that was never opened starts at the top of the list.
    const topOfList = Math.min(window.scrollY, getListStart());
    const isSameView = newView === activeView;

    // During a search the list is shorter, so its position is not useful.
    if (!isSearching) {
      scrollPositionsRef.current[activeView] = readScrollPosition();
    }

    // flushSync updates the page immediately. We need the new list
    // to be on the page before we can scroll to a position in it.
    flushSync(() => {
      setActiveView(newView);
      setIsSearchOpen(false);
      setSearchText("");
      setNotice(null);
      setHighlightedTaskId(taskIdToShow);
    });

    // Pressing the current view again jumps back to the top.
    const savedPosition = isSameView ? null : scrollPositionsRef.current[newView];
    restoreScrollPosition(savedPosition, topOfList);

    if (taskIdToShow) {
      showTaskRow(taskIdToShow);
      window.setTimeout(() => setHighlightedTaskId(null), HIGHLIGHT_TIME);
    }
  }

  // ======================================================
  // SEARCH
  // ======================================================

  function openSearch() {
    if (isSearchOpen) {
      searchInputRef.current.focus();
      return;
    }
    scrollPositionsRef.current[activeView] = readScrollPosition();
    setIsSearchOpen(true);
  }

  function closeSearch() {
    const wasSearching = isSearching;

    flushSync(() => {
      setIsSearchOpen(false);
      setSearchText("");
    });

    if (wasSearching) {
      restoreScrollPosition(scrollPositionsRef.current[activeView], 0);
    }
  }

  function handleToggleSearch() {
    if (isSearchOpen) {
      closeSearch();
    } else {
      openSearch();
    }
  }

  function handleSearchChange(newText) {
    flushSync(() => {
      setSearchText(newText);
      setSearchCollapsedGroups({});
    });
    // Show the results from the top.
    window.scrollTo(0, Math.min(window.scrollY, getListStart()));
  }

  // ======================================================
  // TASKS
  // ======================================================

  function openAddTask() {
    // Tasks must be loaded first, otherwise the new one could be overwritten.
    if (isReady) {
      openAddTaskDialog(null);
    }
  }

  function openAddTaskDialog(draft) {
    setAddTaskDialog((current) => ({ isOpen: true, openCount: current.openCount + 1, draft }));
  }

  function removeFailedTask(id) {
    setFailedTasks((current) => current.filter((task) => task.id !== id));
  }

  function closeAddTask() {
    setAddTaskDialog((current) => ({ ...current, isOpen: false }));
  }

  function openTaskDetails(taskId) {
    setNotice(null);
    data.clearRefusedMessage();
    setSelectedTaskId(taskId);
  }

  function closeTaskDetails() {
    setSelectedTaskId(null);
  }

  // An earlier attempt may have worked, so adding the task again could create a second copy.
  // Ends when the user confirms, and throws an error when the user cancels.
  function confirmAddAgain(title) {
    // Show whether the task has arrived. This only reads the list.
    data.reloadQuietly();

    return new Promise((resolve, reject) => {
      setConfirmDialog({
        title: "Add this task again?",
        message: `"${title}" may already be in your list. Adding it again could create a second copy.`,
        confirmLabel: "Add again",
        onConfirm: resolve,
        onCancel: () => reject(new Error("The task was not added again. Check your list first.")),
      });
    });
  }

  function closeConfirmDialog() {
    // After confirming, the promise above is already done and ignores this.
    confirmDialog?.onCancel?.();
    setConfirmDialog(null);
  }

  // Called by the "New task" window. The error is thrown again so the window can show it.
  async function handleCreateTask({ title, dueDate }) {
    const taskData = { title };
    if (dueDate) {
      taskData.dueDate = dueDate;
    }

    // Each opened window can have one failed task. "Edit again" continues with the same one,
    // so trying again never makes a second entry.
    const { draft, openCount } = addTaskDialog;
    const failedTaskId = draft ? draft.id : openCount;

    const mayBeAddedAlready = failedTasks.some((task) => {
      return task.isUncertain && (task.id === failedTaskId || task.title === title);
    });
    if (mayBeAddedAlready) {
      await confirmAddAgain(title);
    }

    // Hide it while we wait, so it can't be sent twice. It is only removed after a success.
    setFailedTasks((current) =>
      current.map((task) => (task.id === failedTaskId ? { ...task, isSending: true } : task))
    );

    let newTask;
    try {
      newTask = await data.createTask(taskData);
    } catch (error) {
      // Also keep it on the page, in case the user closes the window.
      setFailedTasks((current) => {
        const earlierAttempt = current.find((task) => task.id === failedTaskId);
        const failedTask = {
          id: failedTaskId,
          title,
          dueDate,
          errorMessage: error.message,
          // An earlier attempt may have worked, even when this one surely failed.
          isUncertain: error.isUncertain || earlierAttempt?.isUncertain === true,
          isSending: false,
        };
        if (!earlierAttempt) {
          return [...current, failedTask];
        }
        return current.map((task) => (task.id === failedTaskId ? failedTask : task));
      });
      throw error;
    }
    removeFailedTask(failedTaskId);

    const groupId = getTaskGroupId(newTask, new Date());
    expandGroup(groupId);
    showNotice({
      message: dueDate ? `Added to ${getGroupLabel(groupId)}` : "Added without a date",
      detail: newTask.title,
      actions: [
        { label: "View", onClick: () => handleViewTask(newTask.id, groupId) },
        { label: "Undo", onClick: () => handleUndoCreate(newTask) },
      ],
    });
  }

  function handleViewTask(taskId, groupId) {
    handleSelectView(groupId, taskId);
  }

  async function handleUndoCreate(task) {
    setNotice(null);
    try {
      await data.deleteTask(task.id);
    } catch (error) {
      const message = error.isUncertain ? "Undo may not have worked." : "Couldn't undo.";
      showNotice({ type: "error", message, detail: error.message });
    }
  }

  function handleToggleComplete(task) {
    const wasCompleted = isTaskCompleted(task);
    const previousStatus = task.status;
    const newStatus = wasCompleted ? "PENDING" : "COMPLETED";

    if (wasCompleted) {
      // Make sure the reopened task is visible in the group it returns to.
      expandGroup(getTaskGroupId({ ...task, status: newStatus }, new Date()));
    }

    data.saveTaskChanges(task.id, { status: newStatus });
    showNotice({
      message: wasCompleted ? "Task reopened" : "Task completed",
      detail: task.title,
      actions: [
        {
          label: "Undo",
          onClick: () => {
            setNotice(null);
            data.saveTaskChanges(task.id, { status: previousStatus });
          },
        },
      ],
    });
  }

  function handleToggleFromDetails() {
    closeTaskDetails();
    handleToggleComplete(selectedTask);
  }

  // Deleting is permanent in the database, so we ask first instead of offering "Undo".
  function requestDeleteTask(task) {
    setConfirmDialog({
      title: "Delete this task?",
      message: `"${task.title}" and its subtasks will be permanently deleted.`,
      confirmLabel: "Delete task",
      onConfirm: async () => {
        await data.deleteTask(task.id);
        setSelectedTaskId(null);
        showNotice({ message: "Task deleted", detail: task.title });
      },
    });
  }

  // ======================================================
  // CATEGORIES
  // ======================================================

  // category is null when creating a new one.
  function openCategoryDialog(category) {
    setCategoryDialog((current) => ({
      isOpen: true,
      category,
      openCount: current.openCount + 1,
    }));
  }

  function closeCategoryDialog() {
    setCategoryDialog((current) => ({ ...current, isOpen: false, category: null }));
  }

  async function handleSaveCategory(categoryData) {
    function getFailureMessage(error) {
      return `Category "${categoryData.name}" ${getWasNot(error)} saved.`;
    }

    if (categoryDialog.category) {
      const categoryId = categoryDialog.category.id;
      await runWithNotice(() => data.updateCategory(categoryId, categoryData), getFailureMessage);
      return;
    }

    // A new category is immediately used for the task that is open.
    const newCategory = await runWithNotice(
      () => data.createCategory(categoryData),
      getFailureMessage
    );
    if (selectedTaskId) {
      data.saveTaskChanges(selectedTaskId, { categoryId: newCategory.id });
    }
  }

  function requestDeleteCategory(category) {
    const taskCount = tasks.filter((task) => task.categoryId === category.id).length;
    const taskText = taskCount === 1 ? "1 task" : `${taskCount} tasks`;

    setConfirmDialog({
      title: `Delete "${category.name}"?`,
      message: `${taskText} will stay in your list, but without a category. This can't be undone.`,
      confirmLabel: "Delete category",
      onConfirm: async () => {
        await data.deleteCategory(category.id);
        closeCategoryDialog();
      },
    });
  }

  // ======================================================
  // ACCOUNT
  // ======================================================

  function requestSignOut() {
    if (data.hasUnsavedWork || failedTasks.length > 0) {
      setConfirmDialog({
        title: "Sign out without saving?",
        message: "Some changes may not be saved yet. They could be lost when you sign out now.",
        confirmLabel: "Sign out",
        onConfirm: onSignOut,
      });
      return;
    }

    // The answer may have got lost after signing out had worked. Trying again does no harm.
    runWithNotice(onSignOut, () => "You may still be signed in.").catch(() => {
      // The message on the page already explains it.
    });
  }

  // ======================================================
  // EFFECTS
  // ======================================================

  // Update the clock every minute.
  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(new Date()), 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  // Remember which groups are folded.
  useEffect(() => {
    writeStorage(STORAGE_KEYS.collapsedGroups, JSON.stringify(collapsedGroups));
  }, [collapsedGroups]);

  // Keyboard shortcuts: N = new task, / = search, Escape = close search.
  // There is no dependency list, so the listener always uses the latest functions.
  useEffect(() => {
    function handleKeyDown(event) {
      // Open windows handle their own keys. Shortcuts like Ctrl+N belong to the browser.
      const isDialogOpen = document.querySelector("dialog[open]") !== null;
      if (isDialogOpen || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.key === "Escape" && isSearchOpen) {
        closeSearch();
        return;
      }

      // Never react to letters while the user is typing in a field.
      if (event.target.matches("input, textarea, select")) {
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        openSearch();
      } else if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        openAddTask();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  // ======================================================
  // RENDER
  // ======================================================

  return (
    // reducedMotion="user" turns off movement for people who ask for
    // less motion in their operating system.
    <MotionConfig reducedMotion="user">
      <div className="app">
        <AppHeader
          isSearchOpen={isSearchOpen}
          onToggleSearch={handleToggleSearch}
          sortOption={sortOption}
          onChangeSort={handleChangeSort}
          themePreference={themePreference}
          resolvedTheme={resolvedTheme}
          onChangeTheme={changeTheme}
          user={user}
          onSignOut={requestSignOut}
        />

        <main>
          <TodayBanner now={now} progress={isReady ? getTodayProgress(tasks, now) : null} />

          <div className="page">
            <ViewToolbar
              activeView={activeView}
              onSelectView={(newView) => handleSelectView(newView)}
              groupCounts={groupCounts}
              onAddTask={openAddTask}
              canAddTask={isReady}
            >
              {isSearchOpen && (
                <SearchBar
                  searchText={searchText}
                  onChange={handleSearchChange}
                  onClose={closeSearch}
                  activeView={activeView}
                  inputRef={searchInputRef}
                />
              )}

              {/* role="status" lets screen readers announce new messages. */}
              <div role="status">
                {hasFailedSaves && (
                  <Notice
                    type="error"
                    message="Some changes may not be saved yet."
                    detail={unsavedDetail}
                    actions={[{ label: "Retry", onClick: data.retryFailedSaves }]}
                  />
                )}
                {visibleFailedTasks.map((task) => (
                  <Notice
                    key={task.id}
                    type="error"
                    message={getFailedTaskMessage(task, tasks)}
                    detail={task.errorMessage}
                    actions={[
                      { label: "Edit again", onClick: () => openAddTaskDialog(task) },
                      { label: "Discard", onClick: () => removeFailedTask(task.id) },
                    ]}
                  />
                ))}
                {data.refusedMessage && (
                  <Notice
                    type="error"
                    message="A change couldn't be saved."
                    detail={data.refusedMessage}
                    actions={[{ label: "OK", onClick: data.clearRefusedMessage }]}
                  />
                )}
                {notice && (
                  <Notice
                    key={notice.id}
                    type={notice.type}
                    message={notice.message}
                    detail={notice.detail}
                    actions={notice.actions}
                    onTimeout={closeNotice}
                  />
                )}
              </div>
            </ViewToolbar>

            {/* The key makes React build a new list for each view and search,
                so rows only animate when a task really changes. */}
            <TaskList
              key={`${activeView}:${searchText.trim()}`}
              loadStatus={data.loadStatus}
              loadError={data.loadError}
              onRetry={data.retryLoading}
              tasksByGroup={tasksByGroup}
              activeView={activeView}
              isSearching={isSearching}
              collapsedGroups={isSearching ? searchCollapsedGroups : collapsedGroups}
              onToggleGroup={handleToggleGroup}
              now={now}
              highlightedTaskId={highlightedTaskId}
              onOpenTask={openTaskDetails}
              onToggleComplete={handleToggleComplete}
            />
          </div>
        </main>
      </div>

      {/* ---------- Windows on top of the page ---------- */}
      <AddTaskDialog
        key={`add-task-${addTaskDialog.openCount}`}
        isOpen={addTaskDialog.isOpen}
        onClose={closeAddTask}
        onCreate={handleCreateTask}
        defaultDateKey={defaultDateKey}
        now={now}
        draft={addTaskDialog.draft}
      />

      <Modal
        isOpen={selectedTask !== null}
        onClose={closeTaskDetails}
        title="Task details"
        variant="panel"
        headerExtra={
          <SaveIndicator
            status={data.saveStatuses[selectedTaskId] || ""}
            onRetry={data.retryFailedSaves}
          />
        }
      >
        {selectedTask && (
          <TaskDetails
            key={selectedTask.id}
            task={selectedTask}
            categories={categories}
            now={now}
            errorMessage={detailsMessage}
            refusalCount={data.refusalCounts[selectedTask.id]}
            onSave={(changes, delay) => data.saveTaskChanges(selectedTask.id, changes, delay)}
            onRestoreTitle={(title, delay) => data.restoreTitle(selectedTask.id, title, delay)}
            onToggleComplete={handleToggleFromDetails}
            onDelete={() => requestDeleteTask(selectedTask)}
            onCreateCategory={() => openCategoryDialog(null)}
            onEditCategory={openCategoryDialog}
            subtaskActions={{
              create: (title) =>
                runWithNotice(
                  () => data.createSubtask(selectedTask.id, title),
                  (error) => `Subtask "${title}" ${getWasNot(error)} added.`
                ),
              toggle: (subtask) =>
                runWithNotice(
                  () => data.toggleSubtask(selectedTask.id, subtask),
                  (error) => `Subtask "${subtask.title}" ${getWasNot(error)} changed.`
                ),
              rename: (subtask, title) =>
                runWithNotice(
                  () => data.renameSubtask(selectedTask.id, subtask, title),
                  (error) => `Subtask ${getWasNot(error)} renamed to "${title}".`
                ),
              remove: (subtask) =>
                runWithNotice(
                  () => data.deleteSubtask(selectedTask.id, subtask),
                  (error) => `Subtask "${subtask.title}" ${getWasNot(error)} deleted.`
                ),
            }}
          />
        )}
      </Modal>

      <CategoryDialog
        key={`category-${categoryDialog.openCount}`}
        isOpen={categoryDialog.isOpen}
        category={categoryDialog.category}
        categories={categories}
        onClose={closeCategoryDialog}
        onSave={handleSaveCategory}
        onDelete={requestDeleteCategory}
      />

      <ConfirmDialog dialog={confirmDialog} onClose={closeConfirmDialog} />
    </MotionConfig>
  );
}

export default App;
