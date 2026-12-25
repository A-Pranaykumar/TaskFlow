import { useEffect, useRef, useState } from "react";
import * as api from "../api/api.js";
import { applyTaskChanges } from "../utils/taskUtils.js";

// How long the "Saved" message stays visible.
const SAVED_MESSAGE_TIME = 2500;

// Returns a sorted copy. Categories are always shown in alphabetical order.
function sortCategories(categories) {
  return [...categories].sort((a, b) => a.name.localeCompare(b.name));
}

// Keeps all tasks and categories in memory and saves every change to the backend.
//
// How saving a task works:
// 1. The change is shown on screen immediately.
// 2. It is also written down in "unsavedChanges" until the server confirms it.
// 3. If the connection fails or we sent too many requests, it stays in
//    "unsavedChanges" so it can be retried.
// 4. If the server refuses it, the task goes back to its last confirmed version.
export function useTaskData() {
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
  // How many changes were refused per task ID. Open text fields use it to reset themselves.
  const [refusalCounts, setRefusalCounts] = useState({});

  // Refs hold values that must be up to date immediately, without waiting for a render.
  const unsavedChangesRef = useRef({}); // { taskId: { title: "New title", ... } }
  const confirmedTasksRef = useRef({}); // { taskId: the task as the server last sent it }
  const categoriesRef = useRef([]); // always the same as the "categories" state
  const saveTimersRef = useRef({}); // { taskId: timer ID }
  const runningSavesRef = useRef({}); // { taskId: promise that ends when saving is done }
  const deletingTaskIdsRef = useRef([]); // tasks that are being deleted right now
  const subtaskQueueRef = useRef(Promise.resolve());

  // These notice when data changed on the server while we were loading (see trackWrite).
  const startedWritesRef = useRef(0); // how many writes were ever started
  const runningWritesRef = useRef(0); // how many writes are waiting for an answer
  const isReloadNeededRef = useRef(false); // load again when all writes are done

  // ------------------------------------------------------
  // LOADING
  // ------------------------------------------------------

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

        confirmedTasksRef.current = Object.fromEntries(
          loadedTasks.map((task) => [task.id, task])
        );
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
  }, [loadCounter]);

  function retryLoading() {
    setLoadStatus("loading");
    setLoadCounter((count) => count + 1);
  }

  // Warn before closing the tab while something is not saved yet.
  const hasUnsavedWork = Object.values(saveStatuses).some((status) => {
    return status === "saving" || status === "error";
  });

  useEffect(() => {
    if (!hasUnsavedWork) {
      return undefined;
    }

    function handleBeforeUnload(event) {
      event.preventDefault();
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedWork]);

  // ------------------------------------------------------
  // SMALL HELPERS
  // ------------------------------------------------------

  // Every request that changes something on the server goes through this function,
  // so we know when a list that is being loaded may already be outdated.
  async function trackWrite(sendRequest) {
    startedWritesRef.current += 1;
    runningWritesRef.current += 1;

    try {
      return await sendRequest();
    } catch (error) {
      // After a timeout the server may still have saved it. Load again to find out.
      if (error.isTimeout) {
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

  function isDeleting(taskId) {
    return deletingTaskIdsRef.current.includes(taskId);
  }

  // Starts saving the waiting changes of one task, unless that is already happening.
  function sendUnsavedChanges(taskId) {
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
        confirmedTasksRef.current[taskId] = await trackWrite(() => {
          return api.updateTask(taskId, changes);
        });
        showConfirmedTask(taskId);
        // An earlier edit may have been refused, but the newest one is saved.
        result = "saved";
      } catch (error) {
        const isRateLimited = error.status === 429;
        const isTemporary = isRateLimited || error.status === 0 || error.status >= 500;

        if (isTemporary) {
          setRateLimitMessage(isRateLimited ? error.message : "");
          // Keep the edit so the user can retry. Newer edits win over older ones.
          unsavedChangesRef.current[taskId] = {
            ...changes,
            ...unsavedChangesRef.current[taskId],
          };
          result = "error";
          break;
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

    if (result === "saved" && unsavedChangesRef.current[taskId]) {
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
      await trackWrite(() => api.deleteTask(taskId));
    } catch (error) {
      // 404 means the task is already gone, which is exactly what the user wants.
      if (error.status !== 404) {
        deleteError = error;
      }
    }
    deletingTaskIdsRef.current = deletingTaskIdsRef.current.filter((id) => id !== taskId);

    if (deleteError) {
      // The task still exists, so its waiting edits must be saved after all.
      sendUnsavedChanges(taskId);
      throw deleteError;
    }

    window.clearTimeout(saveTimersRef.current[taskId]);
    delete unsavedChangesRef.current[taskId];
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
    return result;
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
    // Tick the box straight away, and put it back if saving fails.
    updateSubtaskInState(taskId, subtask.id, { isCompleted });

    try {
      await runInOrder(() => api.updateSubtask(subtask.id, { isCompleted }));
    } catch (error) {
      updateSubtaskInState(taskId, subtask.id, { isCompleted: !isCompleted });
      throw error;
    }
  }

  async function renameSubtask(taskId, subtask, title) {
    await runInOrder(() => api.updateSubtask(subtask.id, { title }));
    updateSubtaskInState(taskId, subtask.id, { title });
  }

  async function deleteSubtask(taskId, subtask) {
    await runInOrder(() => api.deleteSubtask(subtask.id));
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

  async function deleteCategory(categoryId) {
    await trackWrite(() => api.deleteCategory(categoryId));

    changeCategories(categoriesRef.current.filter((category) => category.id !== categoryId));
    // The backend keeps the tasks and only removes their category.
    updateTasksInCategory(categoryId, { categoryId: null, category: null });
  }

  return {
    tasks,
    categories,
    loadStatus,
    loadError,
    retryLoading,
    saveStatuses,
    refusedMessage,
    clearRefusedMessage: () => setRefusedMessage(""),
    refusalCounts,
    rateLimitMessage,
    saveTaskChanges,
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
