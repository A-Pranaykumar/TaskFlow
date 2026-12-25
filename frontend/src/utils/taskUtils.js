import { addDaysToKey, getDateKey } from "./dateUtils.js";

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

// Each sort choice maps to the backend's sortBy and order query parameters.
export const SORT_OPTIONS = [
  { value: "newest", label: "Newest first", sortBy: "createdAt", order: "desc" },
  { value: "oldest", label: "Oldest first", sortBy: "createdAt", order: "asc" },
  { value: "dueDate", label: "Due date", sortBy: "dueDate", order: "asc" },
  { value: "priority", label: "Priority", sortBy: "priority", order: "desc" },
];

export const VIEW_TITLES = {
  all: "All tasks",
  today: "Today",
  upcoming: "Upcoming",
  starred: "Starred",
  overdue: "Overdue",
  completed: "Completed",
};

export const CATEGORY_COLORS = [
  "#6366F1",
  "#D9541A",
  "#0E9F9A",
  "#2F9E44",
  "#C2410C",
  "#D6336C",
  "#AE3EC9",
  "#1C7ED6",
  "#E8A317",
  "#64748B",
];

// The backend's limits, repeated here so forms can warn before sending.
export const TITLE_MAX_LENGTH = 200;
export const DESCRIPTION_MAX_LENGTH = 5000;
export const CATEGORY_NAME_MAX_LENGTH = 50;

export function getStatusLabel(status) {
  const option = STATUS_OPTIONS.find((statusOption) => statusOption.value === status);
  if (option) {
    return option.label;
  }
  return status;
}

export function getPriorityLabel(priority) {
  const option = PRIORITY_OPTIONS.find((priorityOption) => priorityOption.value === priority);
  if (option) {
    return option.label;
  }
  return priority;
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
  return { total, completed };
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

  if (changes.status === "COMPLETED" && !isTaskCompleted(task)) {
    updatedTask.completedAt = new Date().toISOString();
  }
  if (changes.status !== undefined && changes.status !== "COMPLETED") {
    updatedTask.completedAt = null;
  }

  return updatedTask;
}

// ------------------------------------------------------
// QUERIES AND COUNTS
// ------------------------------------------------------

// Turns what the user picked on screen into query parameters for GET /api/tasks.
export function buildTaskQueryParams(filters) {
  const params = {};

  // These four views are calculated by the backend.
  const backendViews = ["today", "upcoming", "overdue", "starred"];
  if (backendViews.includes(filters.activeView)) {
    params.view = filters.activeView;
  }

  // The "Completed" view is a status filter. Otherwise use the status dropdown.
  if (filters.activeView === "completed") {
    params.status = "COMPLETED";
  } else if (filters.statusFilter) {
    params.status = filters.statusFilter;
  }

  if (filters.activeView === "category" && filters.activeCategoryId) {
    params.categoryId = filters.activeCategoryId;
  }

  if (filters.priorityFilter) {
    params.priority = filters.priorityFilter;
  }

  if (filters.searchText) {
    params.search = filters.searchText;
  }

  const sortOption = SORT_OPTIONS.find((option) => option.value === filters.sortOption);
  if (sortOption) {
    params.sortBy = sortOption.sortBy;
    params.order = sortOption.order;
  }

  return params;
}

// Numbers shown next to each item in the sidebar.
// Views count only tasks that still need doing; "Completed" counts finished ones.
export function getSidebarCounts(allTasks, now) {
  const todayKey = getDateKey(now);
  const tomorrowKey = addDaysToKey(todayKey, 1);

  const counts = {
    all: 0,
    today: 0,
    upcoming: 0,
    starred: 0,
    overdue: 0,
    completed: 0,
    byCategory: {},
  };

  for (const task of allTasks) {
    if (isTaskCompleted(task)) {
      counts.completed += 1;
      continue;
    }

    counts.all += 1;

    if (task.isStarred) {
      counts.starred += 1;
    }
    if (isTaskOverdue(task, now)) {
      counts.overdue += 1;
    }
    if (task.dueDate !== null) {
      const dueKey = getDateKey(new Date(task.dueDate));
      if (dueKey === todayKey) {
        counts.today += 1;
      }
      // Date keys like "2026-12-25" sort correctly as plain text.
      if (dueKey >= tomorrowKey) {
        counts.upcoming += 1;
      }
    }
    if (task.categoryId) {
      const currentCount = counts.byCategory[task.categoryId] || 0;
      counts.byCategory[task.categoryId] = currentCount + 1;
    }
  }

  return counts;
}

// Progress for tasks due today: how many of them are done.
export function getTodayProgress(allTasks, now) {
  const todayKey = getDateKey(now);
  const tasksDueToday = allTasks.filter((task) => isTaskDueOn(task, todayKey));
  const completedToday = tasksDueToday.filter(isTaskCompleted).length;

  let percentage = 0;
  if (tasksDueToday.length > 0) {
    percentage = Math.round((completedToday / tasksDueToday.length) * 100);
  }

  return { total: tasksDueToday.length, completed: completedToday, percentage };
}

// How many unfinished tasks are due on each day: { "2026-12-25": 3, ... }
export function countOpenTasksByDate(allTasks) {
  const countsByDate = {};

  for (const task of allTasks) {
    if (task.dueDate === null || isTaskCompleted(task)) {
      continue;
    }
    const dueKey = getDateKey(new Date(task.dueDate));
    const currentCount = countsByDate[dueKey] || 0;
    countsByDate[dueKey] = currentCount + 1;
  }

  return countsByDate;
}
