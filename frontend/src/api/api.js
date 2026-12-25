// All communication with the TaskFlow backend goes through this file.
// Components never call fetch() directly; they call the small functions below.

// VITE_API_URL can be set in a frontend .env file. Otherwise use the local backend.
const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

// A custom error so components can show the server's message to the user.
export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

// The one place where fetch() is called.
// Every backend response looks like { success, data?, message?, errors? }.
async function request(path, options = {}) {
  const method = options.method || "GET";
  const fetchOptions = { method, headers: {} };

  if (options.body !== undefined) {
    fetchOptions.headers["Content-Type"] = "application/json";
    fetchOptions.body = JSON.stringify(options.body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, fetchOptions);
  } catch {
    // fetch() only throws when the server could not be reached at all.
    throw new ApiError("Can't reach the server. Check that the backend is running.", 0, []);
  }

  // Read the JSON body. If the server sent something else, treat it as empty.
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || payload === null || payload.success === false) {
    let message = `Request failed (${response.status})`;
    let details = [];

    if (payload && Array.isArray(payload.errors) && payload.errors.length > 0) {
      // Validation errors: show the first one, it is the most useful to read.
      message = payload.errors[0];
      details = payload.errors;
    } else if (payload && payload.message) {
      message = payload.message;
    }

    throw new ApiError(message, response.status, details);
  }

  return payload;
}

// ------------------------------------------------------
// TASKS
// ------------------------------------------------------

// queryString is something like "view=today&sortBy=dueDate" (can be empty).
export async function fetchTasks(queryString) {
  let path = "/tasks";
  if (queryString) {
    path = `/tasks?${queryString}`;
  }
  const payload = await request(path);
  return payload.data;
}

export async function createTask(taskData) {
  const payload = await request("/tasks", { method: "POST", body: taskData });
  return payload.data;
}

export async function updateTask(taskId, changes) {
  const payload = await request(`/tasks/${taskId}`, { method: "PATCH", body: changes });
  return payload.data;
}

export async function deleteTask(taskId) {
  await request(`/tasks/${taskId}`, { method: "DELETE" });
}

// ------------------------------------------------------
// CATEGORIES
// ------------------------------------------------------

export async function fetchCategories() {
  const payload = await request("/categories");
  return payload.data;
}

export async function createCategory(categoryData) {
  const payload = await request("/categories", { method: "POST", body: categoryData });
  return payload.data;
}

export async function updateCategory(categoryId, changes) {
  const payload = await request(`/categories/${categoryId}`, { method: "PATCH", body: changes });
  return payload.data;
}

export async function deleteCategory(categoryId) {
  await request(`/categories/${categoryId}`, { method: "DELETE" });
}

// ------------------------------------------------------
// SUBTASKS
// ------------------------------------------------------

export async function createSubtask(taskId, title) {
  const payload = await request(`/tasks/${taskId}/subtasks`, {
    method: "POST",
    body: { title },
  });
  return payload.data;
}

export async function updateSubtask(subtaskId, changes) {
  const payload = await request(`/subtasks/${subtaskId}`, { method: "PATCH", body: changes });
  return payload.data;
}

export async function deleteSubtask(subtaskId) {
  await request(`/subtasks/${subtaskId}`, { method: "DELETE" });
}

// ------------------------------------------------------
// DASHBOARD
// ------------------------------------------------------

export async function fetchDashboardStats() {
  const payload = await request("/dashboard/stats");
  return payload.data;
}
