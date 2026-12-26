import { getDateKey } from "./dateUtils.js";

// ------------------------------------------------------
// OPTIONS (these match the enums in the backend schema)
// ------------------------------------------------------

export const STATUS_OPTIONS = [
  { value: "PENDING", label: "Pending" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "COMPLETED", label: "Completed" },
];

// Listed from most to least important.
export const PRIORITY_OPTIONS = [
  { value: "URGENT", label: "Urgent" },
  { value: "HIGH", label: "High" },
  { value: "MEDIUM", label: "Medium" },
  { value: "LOW", label: "Low" },
];

export const SORT_OPTIONS = [
  { value: "dueTime", label: "Due time" },
  { value: "priority", label: "Priority" },
  { value: "recentlyAdded", label: "Recently added" },
];

// Screen readers read the label, because a code like "#1C7ED6" says nothing.
export const CATEGORY_COLORS = [
  { value: "#1C7ED6", label: "Blue" },
  { value: "#6C55C5", label: "Purple" },
  { value: "#6366F1", label: "Indigo" },
  { value: "#0E9F9A", label: "Teal" },
  { value: "#2F9E44", label: "Green" },
  { value: "#5C940D", label: "Olive" },
  { value: "#D6336C", label: "Pink" },
  { value: "#AE3EC9", label: "Magenta" },
  { value: "#862E9C", label: "Plum" },
  { value: "#64748B", label: "Gray" },
];

// The backend's limits, repeated here so forms can warn before sending.
export const TITLE_MAX_LENGTH = 200;
export const DESCRIPTION_MAX_LENGTH = 5000;
export const CATEGORY_NAME_MAX_LENGTH = 50;

export function getPriorityLabel(priority) {
  const option = PRIORITY_OPTIONS.find((priorityOption) => priorityOption.value === priority);
  return option ? option.label : priority;
}

// ------------------------------------------------------
// TASK RULES
// ------------------------------------------------------

export function isTaskCompleted(task) {
  return task.status === "COMPLETED";
}

// The same rule as the backend: a task is overdue when it has a due date
// that has already passed and it is not completed yet.
export function isTaskOverdue(task, now) {
  if (task.dueDate === null || isTaskCompleted(task)) {
    return false;
  }
  return new Date(task.dueDate) < now;
}

export function isTaskDueOn(task, dateKey) {
  if (task.dueDate === null) {
    return false;
  }
  return getDateKey(new Date(task.dueDate)) === dateKey;
}

export function getSubtaskProgress(task) {
  const total = task.subtasks.length;
  const completed = task.subtasks.filter((subtask) => subtask.isCompleted).length;
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { total, completed, percentage };
}

// Progress for tasks due today: how many of them are done.
export function getTodayProgress(tasks, now) {
  const todayKey = getDateKey(now);
  const tasksDueToday = tasks.filter((task) => isTaskDueOn(task, todayKey));
  const total = tasksDueToday.length;
  const completed = tasksDueToday.filter(isTaskCompleted).length;
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { total, completed, percentage };
}

// Applies changes to a task on the screen before the server answers
// (an "optimistic update"), so the app feels instant.
export function applyTaskChanges(task, changes, categories) {
  const updatedTask = { ...task, ...changes };

  // The UI shows the category's name and color, so look up the full category.
  if (changes.categoryId !== undefined) {
    const category = categories.find((item) => item.id === changes.categoryId);
    updatedTask.category = category || null;
  }

  return updatedTask;
}

// ------------------------------------------------------
// SEARCHING AND SORTING
// ------------------------------------------------------

// Looks for the text in the title, description, category and subtasks.
export function doesTaskMatchSearch(task, searchText) {
  const textParts = [task.title, task.description || ""];

  if (task.category) {
    textParts.push(task.category.name);
  }
  for (const subtask of task.subtasks) {
    textParts.push(subtask.title);
  }

  return textParts.join(" ").toLowerCase().includes(searchText.trim().toLowerCase());
}

// The three compare functions below return a negative number when
// task A should come before task B, which is what Array.sort() expects.

function compareNewestFirst(taskA, taskB) {
  return new Date(taskB.createdAt) - new Date(taskA.createdAt);
}

function compareDueTime(taskA, taskB) {
  if (taskA.dueDate === taskB.dueDate) {
    return compareNewestFirst(taskA, taskB);
  }
  // Tasks without a due date go to the end.
  if (taskA.dueDate === null) {
    return 1;
  }
  if (taskB.dueDate === null) {
    return -1;
  }
  return new Date(taskA.dueDate) - new Date(taskB.dueDate);
}

function comparePriority(taskA, taskB) {
  const rankA = PRIORITY_OPTIONS.findIndex((option) => option.value === taskA.priority);
  const rankB = PRIORITY_OPTIONS.findIndex((option) => option.value === taskB.priority);

  if (rankA === rankB) {
    return compareDueTime(taskA, taskB);
  }
  return rankA - rankB;
}

// Returns a sorted copy, so the original list in React state is never changed.
export function sortTasks(tasks, sortOption) {
  const sortedTasks = [...tasks];

  if (sortOption === "priority") {
    sortedTasks.sort(comparePriority);
  } else if (sortOption === "recentlyAdded") {
    sortedTasks.sort(compareNewestFirst);
  } else {
    sortedTasks.sort(compareDueTime);
  }

  return sortedTasks;
}
