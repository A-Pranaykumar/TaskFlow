import { useEffect, useEffectEvent, useRef, useState } from "react";
import * as api from "../api/api.js";
import { applyTaskChanges } from "../utils/taskUtils.js";
import { useIsMounted } from "./useIsMounted.js";
import { useLeaveWarning } from "./useLeaveWarning.js";

// How long the "Saved" message stays visible.
const SAVED_MESSAGE_TIME = 2500;

// Returns a sorted copy. Categories are always shown in alphabetical order.
function sortCategories(categories) {
  return [...categories].sort((a, b) => a.name.localeCompare(b.name));
}

// True when our own backend says that a record does not exist (any more).
// A 404 page of the hosting platform is not a refusal, so it doesn't count.
function isAlreadyGone(error) {
  return error.isRefused && error.status === 404;
}

// What our backend answers when the category of a task does not exist (any more).
// The second one means that it disappeared just before saving.
const MISSING_CATEGORY_MESSAGES = ["Category not found", "A related record does not exist"];

function isCategoryRefusal(error) {
  return error.isRefused && MISSING_CATEGORY_MESSAGES.includes(error.message);
}

// Waits for a delete request. If the record is already gone, for example because it was
// deleted in another tab, that is exactly what the user wants. So it is not an error.
async function waitForDeletion(deletion) {
  try {
    await deletion;
  } catch (error) {
    if (!isAlreadyGone(error)) {
      throw error;
    }
  }
}

// Keeps all tasks and categories in memory and saves every change to the backend.
//
// How saving a task works:
// 1. The change is shown on screen immediately.
// 2. It is also written down in "unsavedChanges" until the server confirms it.
// 3. If saving fails for any reason that is not a real refusal (no connection, too many
//    requests, not signed in, an unreadable answer), it stays in "unsavedChanges",
//    so the user can retry it.
// 4. If our backend refuses it, the task goes back to its last confirmed version.
//
// signInCount goes up when the user signs in again after the session has ended.
export function useTaskData(signInCount = 1) {
  const isMountedRef = useIsMounted();
  const [tasks, setTasks] = useState([]);
  const [categories, setCategories] = useState([]);

  // "loading", "ready" or "error" (only for the first load).
  const [loadStatus, setLoadStatus] = useState("loading");
  const [loadError, setLoadError] = useState("");
  // Increasing this number loads everything again.
  const [loadCounter, setLoadCounter] = useState(0);

  // One status per task ID: "saving", "saved", "error" (can retry) or "refused".
  const [saveStatuses, setSaveStatuses] = useState({});
  // The server's explanation when it refused a change.
  const [refusedMessage, setRefusedMessage] = useState("");
  // Why the last failed save has to wait, or "" when it failed for another reason.
  const [rateLimitMessage, setRateLimitMessage] = useState("");
  // The same for "not signed in" (401) and "not allowed" (403).
  const [accessMessage, setAccessMessage] = useState("");
  // How many changes are being sent or wait for their turn, for example ticked subtasks.
  const [unfinishedWriteCount, setUnfinishedWriteCount] = useState(0);
  // How many changes were refused per task ID. Open text fields use it to reset themselves.
  const [refusalCounts, setRefusalCounts] = useState({});

  // Refs hold values that must be up to date immediately, without waiting for a render.
  const unsavedChangesRef = useRef({}); // { taskId: { title: "New title", ... } }
  // { taskId: the object in unsavedChanges when saving last failed }. A newer edit makes
  // a new object, so comparing the two shows if the user changed something since then.
  const failedEditsRef = useRef({});
  const confirmedTasksRef = useRef({}); // { taskId: the task as the server last sent it }
  const categoriesRef = useRef([]); // always the same as the "categories" state
  const saveTimersRef = useRef({}); // { taskId: timer ID }
  const runningSavesRef = useRef({}); // { taskId: promise that ends when saving is done }
  const deletingTaskIdsRef = useRef([]); // tasks that are being deleted right now
  const subtaskQueueRef = useRef(Promise.resolve());
  // { subtaskId: { waitingCount, savedValue } } while ticks of a subtask are being saved
  const subtaskTicksRef = useRef({});
  const deletedCategoryIdsRef = useRef([]); // categories that were deleted on this page
  const categoryDeletionRef = useRef(Promise.resolve()); // ends when the last deletion is done

  // These notice when data changed on the server while we were loading (see trackWrite).
  const startedWritesRef = useRef(0); // how many writes were ever started
  const runningWritesRef = useRef(0); // how many writes are waiting for an answer
  const isReloadNeededRef = useRef(false); // load again when all writes are done

  // ------------------------------------------------------
  // LOADING
  // ------------------------------------------------------

  // After signing in again, save the edits that had to wait. (The first time there are none.)
  const saveWaitingEdits = useEffectEvent(() => retryFailedSaves());
  useEffect(() => {
    saveWaitingEdits();
  }, [signInCount]);

  useEffect(() => {
    // Ignore the answer if the component is gone or a newer load has started.
    let isCancelled = false;
    const startedWritesBefore = startedWritesRef.current;
    const wasWritingBefore = runningWritesRef.current > 0;

    Promise.all([api.fetchTasks(""), api.fetchCategories()])
      .then(([loadedTasks, loadedCategories]) => {
        if (isCancelled) {
          return;
        }

        // Something was created, changed or deleted while we were loading, so this
        // answer may be outdated. Ignore it and load again when the writes are done.
        if (wasWritingBefore || startedWritesRef.current !== startedWritesBefore) {
          if (runningWritesRef.current > 0) {
            isReloadNeededRef.current = true;
          } else {
            setLoadCounter((count) => count + 1);
          }
          return;
        }

        confirmedTasksRef.current = Object.fromEntries(loadedTasks.map((task) => [task.id, task]));
        categoriesRef.current = loadedCategories;

        // Put edits that are still waiting to be saved back on top of the loaded tasks.
        const tasksWithEdits = loadedTasks.map((task) => {
          const waitingChanges = unsavedChangesRef.current[task.id] || {};
          return applyTaskChanges(task, waitingChanges, loadedCategories);
        });

        setTasks(tasksWithEdits);
        setCategories(loadedCategories);
        setLoadStatus("ready");
      })
      .catch((error) => {
        if (isCancelled) {
          return;
        }
        setLoadError(error.message);
        // If tasks are already on screen, keep showing them.
        setLoadStatus((current) => (current === "ready" ? "ready" : "error"));
      });

    return () => {
      isCancelled = true;
    };
  }, [loadCounter, signInCount]);

  // Loads the newest data while everything on screen stays visible.
  function reloadQuietly() {
    setLoadCounter((count) => count + 1);
  }

  function retryLoading() {
    setLoadStatus("loading");
    setLoadCounter((count) => count + 1);
  }

  // Warn before closing the tab while something is not saved yet.
  const hasUnsavedEdits = Object.values(saveStatuses).some((status) => {
    return status === "saving" || status === "error";
  });
  const hasUnsavedWork = hasUnsavedEdits || unfinishedWriteCount > 0;
  useLeaveWarning(hasUnsavedWork);

  // ------------------------------------------------------
  // SMALL HELPERS
  // ------------------------------------------------------

  // Counts a change as unsaved work until it has succeeded or failed.
  async function countAsUnfinished(change) {
    setUnfinishedWriteCount((count) => count + 1);
    try {
      return await change;
    } finally {
      setUnfinishedWriteCount((count) => count - 1);
    }
  }

  // Every request that changes something on the server goes through this function,
  // so we know when a list that is being loaded may already be outdated.
  async function trackWrite(sendRequest) {
    // After signing out, a waiting change must not be sent with the login of the next user.
    if (!isMountedRef.current) {
      throw new Error("The app was closed before this change was sent.");
    }

    startedWritesRef.current += 1;
    runningWritesRef.current += 1;

    try {
      return await countAsUnfinished(sendRequest());
    } catch (error) {
      // The server may still have saved it, for example after a timeout. Load again to find out.
      // Or the record was deleted elsewhere, so our list is outdated.
      if (error.isUncertain || isAlreadyGone(error)) {
        isReloadNeededRef.current = true;
      }
      throw error;
    } finally {
      runningWritesRef.current -= 1;
      if (runningWritesRef.current === 0 && isReloadNeededRef.current) {
        isReloadNeededRef.current = false;
        setLoadCounter((count) => count + 1);
      }
    }
  }

  // Changes the categories in the ref and on screen together.
  function changeCategories(newCategories) {
    categoriesRef.current = newCategories;
    setCategories(newCategories);
  }

  // Each task holds a copy of its category, so a changed category must be updated
  // on every task that uses it: on screen and in the confirmed versions.
  function updateTasksInCategory(categoryId, changes) {
    function updateTask(task) {
      return task.categoryId === categoryId ? { ...task, ...changes } : task;
    }

    setTasks((currentTasks) => currentTasks.map(updateTask));
    for (const task of Object.values(confirmedTasksRef.current)) {
      confirmedTasksRef.current[task.id] = updateTask(task);
    }
  }

  // Replaces one task on screen. makeUpdatedTask receives the current
  // task and returns the new version.
  function updateTaskInState(taskId, makeUpdatedTask) {
    setTasks((currentTasks) =>
      currentTasks.map((task) => (task.id === taskId ? makeUpdatedTask(task) : task))
    );
  }

  function setSaveStatus(taskId, status) {
    setSaveStatuses((current) => ({ ...current, [taskId]: status }));
  }

  function showSavedForAMoment(taskId) {
    setSaveStatus(taskId, "saved");

    window.setTimeout(() => {
      setSaveStatuses((current) => {
        // A newer save may have started in the meantime, so leave that one alone.
        if (current[taskId] !== "saved") {
          return current;
        }
        return { ...current, [taskId]: "" };
      });
    }, SAVED_MESSAGE_TIME);
  }

  // ------------------------------------------------------
  // SAVING TASKS
  // ------------------------------------------------------

  // Shows a change immediately and saves it after "delay" milliseconds.
  // Text fields use a delay, so we don't send a request for every letter.
  function saveTaskChanges(taskId, changes, delay = 0) {
    updateTaskInState(taskId, (task) => applyTaskChanges(task, changes, categoriesRef.current));

    unsavedChangesRef.current[taskId] = { ...unsavedChangesRef.current[taskId], ...changes };
    setSaveStatus(taskId, "saving");

    window.clearTimeout(saveTimersRef.current[taskId]);
    saveTimersRef.current[taskId] = window.setTimeout(() => sendUnsavedChanges(taskId), delay);
  }

  // Shows the version of a task that the server last confirmed,
  // with edits that are still waiting to be saved on top.
  function showConfirmedTask(taskId) {
    const confirmedTask = confirmedTasksRef.current[taskId];
    const waitingChanges = unsavedChangesRef.current[taskId] || {};

    updateTaskInState(taskId, (currentTask) => {
      // Subtasks are saved separately, so keep the ones on screen.
      const mergedTask = { ...confirmedTask, subtasks: currentTask.subtasks };
      return applyTaskChanges(mergedTask, waitingChanges, categoriesRef.current);
    });
  }

  // Removes one field from the waiting changes of a task, for example a category
  // that no longer exists. All other fields keep waiting.
  function forgetWaitingField(taskId, field) {
    const waitingChanges = unsavedChangesRef.current[taskId] || {};
    delete waitingChanges[field];

    if (Object.keys(waitingChanges).length === 0) {
      // Nothing is left to save.
      window.clearTimeout(saveTimersRef.current[taskId]);
      delete unsavedChangesRef.current[taskId];
      if (runningSavesRef.current[taskId] === undefined) {
        setSaveStatus(taskId, "");
      }
    }

    // Only this field goes back. Other edits may be on their way to the server right now.
    const confirmedTask = confirmedTasksRef.current[taskId];
    if (!confirmedTask) {
      // A reload can remove the task as well as its category. There is no row to
      // restore. Any other queued fields still go through the normal save path.
      return;
    }
    const savedValue = confirmedTask[field];
    updateTaskInState(taskId, (task) => {
      return applyTaskChanges(task, { [field]: savedValue }, categoriesRef.current);
    });
  }

  // Goes back to an earlier title, after the user erased the title completely.
  function restoreTitle(taskId, title, delay) {
    const isConfirmed = confirmedTasksRef.current[taskId].title === title;
    // The server may already have (or still get) a half-erased title. Then the
    // earlier title must really be sent.
    const mayBeDifferentOnServer =
      runningSavesRef.current[taskId] !== undefined || failedEditsRef.current[taskId] !== undefined;

    if (isConfirmed && !mayBeDifferentOnServer) {
      forgetWaitingField(taskId, "title");
    } else {
      saveTaskChanges(taskId, { title }, delay);
    }
  }

  function isMissingCategory(categoryId) {
    return Boolean(categoryId) && !categoriesRef.current.some(({ id }) => id === categoryId);
  }

  // The backend refuses a whole request when its category does not exist.
  // If that is the reason, the other fields wait to be sent without the category.
  // We believe the backend and not our own list: the category may have been deleted on
  // another device, and then our list still contains it.
  async function keepEditWithoutMissingCategory(taskId, changes, error) {
    if (!changes.categoryId || !isCategoryRefusal(error)) {
      return false;
    }

    const remainingChanges = { ...changes };
    delete remainingChanges.categoryId;
    // Newer edits win over older ones.
    unsavedChangesRef.current[taskId] = {
      ...remainingChanges,
      ...unsavedChangesRef.current[taskId],
    };
    if (Object.keys(unsavedChangesRef.current[taskId]).length === 0) {
      delete unsavedChangesRef.current[taskId];
    }
    showConfirmedTask(taskId);

    // The user may be deleting the category on this page right now. Wait until we know.
    await categoryDeletionRef.current;
    if (!deletedCategoryIdsRef.current.includes(changes.categoryId)) {
      // It disappeared elsewhere. Explain that, and load the real categories.
      setLoadCounter((count) => count + 1);
      if (!isDeleting(taskId)) {
        setRefusedMessage(error.message);
      }
    }
    return true;
  }

  function isDeleting(taskId) {
    return deletingTaskIdsRef.current.includes(taskId);
  }

  // Starts saving the waiting changes of one task, unless that is already happening.
  function sendUnsavedChanges(taskId) {
    // The category can be gone when the list was loaded again.
    if (isMissingCategory(unsavedChangesRef.current[taskId]?.categoryId)) {
      forgetWaitingField(taskId, "categoryId");
    }

    const isAlreadySending = runningSavesRef.current[taskId] !== undefined;
    if (isAlreadySending || isDeleting(taskId) || !unsavedChangesRef.current[taskId]) {
      return;
    }
    runningSavesRef.current[taskId] = sendInOrder(taskId);
  }

  // Sends the waiting changes of one task, one request at a time.
  // This way an old answer can never overwrite a newer edit.
  async function sendInOrder(taskId) {
    setSaveStatus(taskId, "saving");
    let result = "saved";

    // New edits can arrive while we wait for the server, so check again after each request.
    // Stop when the user deletes the task: saving it would be pointless.
    while (unsavedChangesRef.current[taskId] && !isDeleting(taskId)) {
      const changes = unsavedChangesRef.current[taskId];
      delete unsavedChangesRef.current[taskId];

      try {
        const savedTask = await trackWrite(() => api.updateTask(taskId, changes));
        // This answer can be older than the deletion of its category.
        if (deletedCategoryIdsRef.current.includes(savedTask.categoryId)) {
          savedTask.categoryId = null;
          savedTask.category = null;
        }
        confirmedTasksRef.current[taskId] = savedTask;
        delete failedEditsRef.current[taskId];
        showConfirmedTask(taskId);
        // An earlier edit may have been refused, but the newest one is saved.
        result = "saved";
      } catch (error) {
        if (!error.isRefused) {
          const isAccessProblem = error.status === 401 || error.status === 403;
          setRateLimitMessage(error.status === 429 ? error.message : "");
          setAccessMessage(isAccessProblem ? error.message : "");
          // Keep the edit so the user can retry. Newer edits win over older ones.
          unsavedChangesRef.current[taskId] = {
            ...changes,
            ...unsavedChangesRef.current[taskId],
          };
          failedEditsRef.current[taskId] = unsavedChangesRef.current[taskId];
          result = "error";
          break;
        }

        if (await keepEditWithoutMissingCategory(taskId, changes, error)) {
          result = "";
          continue;
        }

        // The server said no (for example: the task was deleted in another tab).
        // Retrying won't help, so undo the change and load the real data again.
        // Undoing first means the screen is also right when loading fails.
        result = "refused";
        showConfirmedTask(taskId);
        setRefusalCounts((current) => ({ ...current, [taskId]: (current[taskId] || 0) + 1 }));
        setLoadCounter((count) => count + 1);
        // Nobody needs to know about a refused edit to a task that is being deleted.
        if (!isDeleting(taskId)) {
          setRefusedMessage(error.message);
        }
      }
    }

    delete runningSavesRef.current[taskId];

    if (result !== "error" && unsavedChangesRef.current[taskId]) {
      // Deleting interrupted us. deleteTask() decides what happens to these edits.
      return;
    }
    if (result === "saved") {
      showSavedForAMoment(taskId);
    } else {
      setSaveStatus(taskId, result);
    }
  }

  function retryFailedSaves() {
    for (const taskId of Object.keys(unsavedChangesRef.current)) {
      sendUnsavedChanges(taskId);
    }
  }

  // The functions below throw an error when the request fails,
  // so the component that called them can show the message.

  async function createTask(taskData) {
    const newTask = await trackWrite(() => api.createTask(taskData));
    confirmedTasksRef.current[newTask.id] = newTask;
    setTasks((currentTasks) => [newTask, ...currentTasks]);
    return newTask;
  }

  async function deleteTask(taskId) {
    // Don't save edits to a task that is about to disappear.
    window.clearTimeout(saveTimersRef.current[taskId]);
    deletingTaskIdsRef.current.push(taskId);

    // An edit may already be on its way. Let it finish, so it can't arrive after the deletion.
    await runningSavesRef.current[taskId];

    let deleteError = null;
    try {
      await trackWrite(() => waitForDeletion(api.deleteTask(taskId)));
    } catch (error) {
      deleteError = error;
    }
    deletingTaskIdsRef.current = deletingTaskIdsRef.current.filter((id) => id !== taskId);

    if (deleteError) {
      // The task still exists, so its waiting edits must be saved after all.
      // Edits that already failed wait for "Retry", so we never repeat them by ourselves.
      if (unsavedChangesRef.current[taskId] !== failedEditsRef.current[taskId]) {
        sendUnsavedChanges(taskId);
      }
      throw deleteError;
    }

    window.clearTimeout(saveTimersRef.current[taskId]);
    delete unsavedChangesRef.current[taskId];
    delete failedEditsRef.current[taskId];
    delete confirmedTasksRef.current[taskId];
    setSaveStatus(taskId, "");
    setTasks((currentTasks) => currentTasks.filter((task) => task.id !== taskId));
  }

  // ------------------------------------------------------
  // SUBTASKS
  // ------------------------------------------------------

  // Runs subtask requests one after another. Ticking a box twice quickly
  // therefore always reaches the database in the right order.
  function runInOrder(sendRequest) {
    const result = subtaskQueueRef.current.then(() => trackWrite(sendRequest));
    // A failed request must not block the ones behind it.
    subtaskQueueRef.current = result.catch(() => {});
    return countAsUnfinished(result);
  }

  async function createSubtask(taskId, title) {
    const newSubtask = await runInOrder(() => api.createSubtask(taskId, title));
    updateTaskInState(taskId, (task) => ({ ...task, subtasks: [...task.subtasks, newSubtask] }));
  }

  function updateSubtaskInState(taskId, subtaskId, changes) {
    updateTaskInState(taskId, (task) => ({
      ...task,
      subtasks: task.subtasks.map((subtask) => {
        return subtask.id === subtaskId ? { ...subtask, ...changes } : subtask;
      }),
    }));
  }

  async function toggleSubtask(taskId, subtask) {
    const isCompleted = !subtask.isCompleted;
    // Without earlier ticks that are still waiting, the box shows what the server has.
    const ticks = subtaskTicksRef.current[subtask.id] || {
      waitingCount: 0,
      savedValue: subtask.isCompleted,
    };
    subtaskTicksRef.current[subtask.id] = ticks;
    ticks.waitingCount += 1;

    // Tick the box straight away.
    updateSubtaskInState(taskId, subtask.id, { isCompleted });

    try {
      await runInOrder(() => api.updateSubtask(subtask.id, { isCompleted }));
      ticks.savedValue = isCompleted;
    } finally {
      ticks.waitingCount -= 1;
      // After the last answer, show what was really saved. Until then, keep the newest choice.
      if (ticks.waitingCount === 0) {
        delete subtaskTicksRef.current[subtask.id];
        updateSubtaskInState(taskId, subtask.id, { isCompleted: ticks.savedValue });
      }
    }
  }

  async function renameSubtask(taskId, subtask, title) {
    await runInOrder(() => api.updateSubtask(subtask.id, { title }));
    updateSubtaskInState(taskId, subtask.id, { title });
  }

  async function deleteSubtask(taskId, subtask) {
    await runInOrder(() => waitForDeletion(api.deleteSubtask(subtask.id)));
    updateTaskInState(taskId, (task) => ({
      ...task,
      subtasks: task.subtasks.filter((item) => item.id !== subtask.id),
    }));
  }

  // ------------------------------------------------------
  // CATEGORIES
  // ------------------------------------------------------

  async function createCategory(categoryData) {
    const newCategory = await trackWrite(() => api.createCategory(categoryData));
    changeCategories(sortCategories([...categoriesRef.current, newCategory]));
    return newCategory;
  }

  async function updateCategory(categoryId, categoryData) {
    const savedCategory = await trackWrite(() => api.updateCategory(categoryId, categoryData));

    const newCategories = categoriesRef.current.map((category) => {
      return category.id === categoryId ? savedCategory : category;
    });
    changeCategories(sortCategories(newCategories));
    updateTasksInCategory(categoryId, { category: savedCategory });
  }

  function deleteCategory(categoryId) {
    const deletion = deleteCategoryEverywhere(categoryId);
    // Saves that are refused in the meantime wait for this (see keepEditWithoutMissingCategory).
    categoryDeletionRef.current = deletion.catch(() => {});
    return deletion;
  }

  async function deleteCategoryEverywhere(categoryId) {
    await trackWrite(() => waitForDeletion(api.deleteCategory(categoryId)));

    deletedCategoryIdsRef.current.push(categoryId);
    changeCategories(categoriesRef.current.filter((category) => category.id !== categoryId));
    // The backend keeps the tasks and only removes their category.
    updateTasksInCategory(categoryId, { categoryId: null, category: null });

    // Edits that are still waiting must not send the deleted category either.
    for (const taskId of Object.keys(unsavedChangesRef.current)) {
      if (unsavedChangesRef.current[taskId].categoryId === categoryId) {
        forgetWaitingField(taskId, "categoryId");
      }
    }
  }

  return {
    tasks,
    categories,
    loadStatus,
    loadError,
    retryLoading,
    reloadQuietly,
    saveStatuses,
    refusedMessage,
    clearRefusedMessage: () => setRefusedMessage(""),
    refusalCounts,
    hasUnsavedWork,
    rateLimitMessage,
    accessMessage,
    saveTaskChanges,
    restoreTitle,
    retryFailedSaves,
    createTask,
    deleteTask,
    createSubtask,
    toggleSubtask,
    renameSubtask,
    deleteSubtask,
    createCategory,
    updateCategory,
    deleteCategory,
  };
}
