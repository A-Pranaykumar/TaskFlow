// All communication with the TaskFlow backend goes through this file.
// Components never call fetch() directly; they call the small functions below.

// VITE_API_URL can be set in a frontend .env file. Otherwise use the local backend.
const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

// Stop waiting for an answer after this long (in milliseconds).
const REQUEST_TIMEOUT = 15000;

// A custom error so components can show the server's message to the user.
export class ApiError extends Error {
  constructor(message, status, details, isTimeout = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    // After a timeout we don't know if the server still did what we asked.
    this.isTimeout = isTimeout;
  }
}

function createTimeoutError(method) {
  let message = "The server took too long to answer. Please try again.";
  if (method !== "GET") {
    message =
      "The server took too long to answer. The change may still have been saved, so check before trying again.";
  }
  return new ApiError(message, 0, [], true);
}

// Reads the JSON body. If the server sent something else, treat it as empty.
async function readPayload(response) {
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null;
    }
    // The connection broke while the answer was arriving.
    throw error;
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

  // The controller lets us cancel a request that takes too long.
  // We never repeat a request automatically, because that could save something twice.
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  let response;
  let payload;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...fetchOptions,
      signal: controller.signal,
    });
    payload = await readPayload(response);
  } catch {
    if (controller.signal.aborted) {
      throw createTimeoutError(method);
    }
    // Otherwise the server could not be reached, or the connection broke.
    throw new ApiError("Can't reach the server. Check that the backend is running.", 0, []);
  } finally {
    clearTimeout(timeoutId);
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
