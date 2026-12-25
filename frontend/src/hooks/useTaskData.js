import { useEffect, useRef, useState } from "react";
import * as api from "../api/api.js";
import { applyTaskChanges } from "../utils/taskUtils.js";

// How long the "Saved" message stays visible.
const SAVED_MESSAGE_TIME = 2500;

// Keeps all tasks and categories in memory and saves every change to the backend.
//
// How saving a task works:
// 1. The change is shown on screen immediately.
// 2. It is also written down in "unsavedChanges" until the server confirms it.
// 3. If the connection fails, it stays in "unsavedChanges" so it can be retried.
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

  // Refs hold values that must be up to date immediately, without waiting for a render.
  const unsavedChangesRef = useRef({}); // { taskId: { title: "New title", ... } }
  const saveTimersRef = useRef({}); // { taskId: timer ID }
  const busyTaskIdsRef = useRef([]); // tasks that are being sent right now
  const subtaskQueueRef = useRef(Promise.resolve());

  // ------------------------------------------------------
  // LOADING
  // ------------------------------------------------------

  useEffect(() => {
    // Ignore the answer if the component is gone or a newer load has started.
    let isCancelled = false;

    Promise.all([api.fetchTasks(""), api.fetchCategories()])
      .then(([loadedTasks, loadedCategories]) => {
        if (isCancelled) {
          return;
        }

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
    updateTaskInState(taskId, (task) => applyTaskChanges(task, changes, categories));

    unsavedChangesRef.current[taskId] = { ...unsavedChangesRef.current[taskId], ...changes };
    setSaveStatus(taskId, "saving");

    window.clearTimeout(saveTimersRef.current[taskId]);
    saveTimersRef.current[taskId] = window.setTimeout(() => sendUnsavedChanges(taskId), delay);
  }

  // Sends the waiting changes of one task, one request at a time.
  // This way an old answer can never overwrite a newer edit.
  async function sendUnsavedChanges(taskId) {
    const isAlreadySending = busyTaskIdsRef.current.includes(taskId);
    if (isAlreadySending || !unsavedChangesRef.current[taskId]) {
      return;
    }

    busyTaskIdsRef.current.push(taskId);
    setSaveStatus(taskId, "saving");
    let result = "saved";

    // New edits can arrive while we wait for the server, so check again after each request.
    while (unsavedChangesRef.current[taskId]) {
      const changes = unsavedChangesRef.current[taskId];
      delete unsavedChangesRef.current[taskId];

      try {
        const savedTask = await api.updateTask(taskId, changes);
        const newerChanges = unsavedChangesRef.current[taskId] || {};

        updateTaskInState(taskId, (currentTask) => {
          // Subtasks are saved separately, so keep the ones on screen.
          const mergedTask = { ...savedTask, subtasks: currentTask.subtasks };
          return applyTaskChanges(mergedTask, newerChanges, categories);
        });
      } catch (error) {
        const isConnectionProblem = error.status === 0 || error.status >= 500;

        if (isConnectionProblem) {
          // Keep the edit so the user can retry. Newer edits win over older ones.
          unsavedChangesRef.current[taskId] = {
            ...changes,
            ...unsavedChangesRef.current[taskId],
          };
          result = "error";
          break;
        }

        // The server said no (for example: the task was deleted in another tab).
        // Retrying won't help, so load the real data again.
        result = "refused";
        setRefusedMessage(error.message);
        setLoadCounter((count) => count + 1);
      }
    }

    busyTaskIdsRef.current = busyTaskIdsRef.current.filter((id) => id !== taskId);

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
    const newTask = await api.createTask(taskData);
    setTasks((currentTasks) => [newTask, ...currentTasks]);
    return newTask;
  }

  async function deleteTask(taskId) {
    // Don't save edits to a task that is about to disappear.
    window.clearTimeout(saveTimersRef.current[taskId]);

    try {
      await api.deleteTask(taskId);
    } catch (error) {
      // The task still exists, so its waiting edits must be saved after all.
      sendUnsavedChanges(taskId);
      throw error;
    }

    delete unsavedChangesRef.current[taskId];
    setSaveStatus(taskId, "");
    setTasks((currentTasks) => currentTasks.filter((task) => task.id !== taskId));
  }

  // ------------------------------------------------------
  // SUBTASKS
  // ------------------------------------------------------

  // Runs subtask requests one after another. Ticking a box twice quickly
  // therefore always reaches the database in the right order.
  function runInOrder(sendRequest) {
    const result = subtaskQueueRef.current.then(sendRequest);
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
    const newCategory = await api.createCategory(categoryData);
    setCategories((current) => {
      return [...current, newCategory].sort((a, b) => a.name.localeCompare(b.name));
    });
    return newCategory;
  }

  async function updateCategory(categoryId, categoryData) {
    const savedCategory = await api.updateCategory(categoryId, categoryData);

    setCategories((current) =>
      current.map((category) => (category.id === categoryId ? savedCategory : category))
    );
    // Each task holds a copy of its category's name and color, so update those too.
    setTasks((currentTasks) =>
      currentTasks.map((task) =>
        task.categoryId === categoryId ? { ...task, category: savedCategory } : task
      )
    );
  }

  async function deleteCategory(categoryId) {
    await api.deleteCategory(categoryId);

    setCategories((current) => current.filter((category) => category.id !== categoryId));
    // The backend keeps the tasks and only removes their category.
    setTasks((currentTasks) =>
      currentTasks.map((task) =>
        task.categoryId === categoryId ? { ...task, categoryId: null, category: null } : task
      )
    );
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
