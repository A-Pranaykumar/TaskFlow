export const TEST_USER = { id: "user-1", email: "asha@gmail.com", name: "Asha Rao" };

// Creates a complete task, as the backend would send it.
// Pass only the fields that matter for your test:
//   makeTask({ id: "task-1", title: "Buy milk" })
export function makeTask(changes = {}) {
  return {
    id: "task-1",
    title: "Example task",
    description: null,
    status: "PENDING",
    priority: "MEDIUM",
    isStarred: false,
    dueDate: null,
    completedAt: null,
    createdAt: "2026-01-01T06:00:00.000Z",
    updatedAt: "2026-01-01T06:00:00.000Z",
    categoryId: null,
    category: null,
    subtasks: [],
    isOverdue: false,
    ...changes,
  };
}

export function makeCategory(changes = {}) {
  return { id: "category-1", name: "Work", color: "#1C7ED6", taskCount: 0, ...changes };
}

export function makeSubtask(changes = {}) {
  return {
    id: "subtask-1",
    title: "Example subtask",
    isCompleted: false,
    createdAt: "2026-01-01T06:00:00.000Z",
    taskId: "task-1",
    ...changes,
  };
}
