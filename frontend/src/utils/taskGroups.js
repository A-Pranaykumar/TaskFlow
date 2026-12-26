import {
  CalendarOff,
  CalendarRange,
  CircleAlert,
  CircleCheck,
  SunMedium,
  Sunrise,
} from "lucide-react";
import {
  addDaysToKey,
  formatShortDate,
  formatTime,
  getDateKey,
  hasSpecificTime,
} from "./dateUtils.js";
import { isTaskCompleted, isTaskOverdue } from "./taskUtils.js";

// The groups, in the order they appear on the page.
export const TASK_GROUPS = [
  { id: "overdue", label: "Overdue", icon: CircleAlert },
  { id: "today", label: "Today", icon: SunMedium },
  { id: "tomorrow", label: "Tomorrow", icon: Sunrise },
  { id: "upcoming", label: "Upcoming", icon: CalendarRange },
  { id: "noDate", label: "No date", icon: CalendarOff },
  { id: "completed", label: "Completed", icon: CircleCheck },
];

export function getGroupLabel(groupId) {
  return TASK_GROUPS.find((group) => group.id === groupId).label;
}

// Decides which group a task belongs to.
// It returns after the first match, so a task can never be in two groups.
export function getTaskGroupId(task, now) {
  if (isTaskCompleted(task)) {
    return "completed";
  }
  if (task.dueDate === null) {
    return "noDate";
  }
  // This also covers tasks due earlier today, exactly like the backend.
  if (isTaskOverdue(task, now)) {
    return "overdue";
  }

  const todayKey = getDateKey(now);
  const dueKey = getDateKey(new Date(task.dueDate));

  if (dueKey === todayKey) {
    return "today";
  }
  if (dueKey === addDaysToKey(todayKey, 1)) {
    return "tomorrow";
  }
  return "upcoming";
}

// Splits a list of tasks into { overdue: [...], today: [...], ... }.
export function groupTasks(tasks, now) {
  const tasksByGroup = {};
  for (const group of TASK_GROUPS) {
    tasksByGroup[group.id] = [];
  }

  for (const task of tasks) {
    const groupId = getTaskGroupId(task, now);
    tasksByGroup[groupId].push(task);
  }

  return tasksByGroup;
}

// The text on the right of a row, for example "10:30 AM" or "3 Jan · 10:30 AM".
// Today and Tomorrow don't repeat the date, because the group title already says it.
export function getRowTimeLabel(task, groupId, now) {
  if (task.dueDate === null) {
    return "";
  }

  const labelParts = [];
  if (groupId === "overdue" || groupId === "upcoming") {
    labelParts.push(formatShortDate(task.dueDate, now));
  }
  if (hasSpecificTime(task.dueDate)) {
    labelParts.push(formatTime(task.dueDate));
  }
  return labelParts.join(" · ");
}
