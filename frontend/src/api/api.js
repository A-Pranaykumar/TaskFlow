// All communication with the TaskFlow backend goes through this file.
// Components never call fetch() directly; they call the small functions below.

// Decides where the backend is:
// 1. VITE_API_URL, if it is set (for example in a frontend .env file).
// 2. The local backend, while developing with "npm run dev".
// 3. The same address as the website. A published website must never look for localhost.
export function getApiBaseUrl(customUrl, isDevelopment) {
  if (customUrl) {
    return customUrl;
  }
  return isDevelopment ? "http://localhost:5000/api" : "/api";
}

const API_BASE_URL = getApiBaseUrl(import.meta.env.VITE_API_URL, import.meta.env.DEV);

// Stop waiting for an answer after this long (in milliseconds).
const REQUEST_TIMEOUT = 15000;

// Added to the message when a change may have reached the database.
const MAY_BE_SAVED = "The change may still have been saved, so check before trying again.";
const CANNOT_REACH_SERVER = "Can't reach the server. Check your connection and try again.";

// A custom error so components can show the server's message to the user.
export class ApiError extends Error {
  constructor(
    message,
    status,
    details,
    { isTimeout = false, isRefused = false, isUncertain = false, isSignedOut = false } = {}
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.isTimeout = isTimeout;
    // true only when our backend understood the request and said no.
    // Sending the same request again would not help.
    this.isRefused = isRefused;
    // true when we don't know if the server still did what we asked.
    this.isUncertain = isUncertain;
    // true only when our own backend says that nobody (or somebody else) is signed in.
    this.isSignedOut = isSignedOut;
  }
}

// isWrite: the request can create, change or delete something.
function createTimeoutError(isWrite) {
  const advice = isWrite ? MAY_BE_SAVED : "Please try again.";
  return new ApiError(`The server took too long to answer. ${advice}`, 0, [], {
    isTimeout: true,
    isUncertain: true,
  });
}

// The server could not be reached, or the connection broke later. The browser doesn't tell us
// which one, so the server may have received a change even when no answer arrived.
function createConnectionError(isWrite, hasAnswerStarted) {
  const message = isWrite ? `The connection broke. ${MAY_BE_SAVED}` : CANNOT_REACH_SERVER;
  return new ApiError(message, 0, [], { isUncertain: isWrite || hasAnswerStarted });
}

// These statuses don't say that something is wrong with the change itself:
// not signed in, not allowed, too slow, too many requests.
const NOT_A_REFUSAL = [401, 403, 408, 429];

// Makes an error from an answer that is not a usable success.
function createAnswerError(isWrite, status, payload) {
  // Other answers can come from the hosting platform or a firewall. They may contain
  // HTML or internal details, so their text is never shown.
  const isFromBackend = payload?.success === false;
  const isSuccessStatus = status >= 200 && status < 300;

  const isRefused =
    isFromBackend && status >= 400 && status < 500 && !NOT_A_REFUSAL.includes(status);
  // 504 means that a server in between stopped waiting for our backend.
  // After any other server problem, a change can still have reached the database: our backend
  // stops waiting for a slow query, but PostgreSQL may finish it.
  const isUncertain =
    status === 504 || (isSuccessStatus && !isFromBackend) || (isWrite && status >= 500);
  const isSignedOut = isFromBackend && status === 401;

  let message = `Request failed (${status})`;
  let details = [];

  if (isSignedOut) {
    message = "Your session has ended. Sign in again, then try again.";
  } else if (status === 401) {
    // The hosting platform can protect a preview with its own login.
    message =
      "You are not signed in, or your session has ended. Sign in again in another tab, then try again.";
  } else if (status === 403 && !isFromBackend) {
    message = "You don't have permission to do this.";
  } else if (isUncertain && isWrite) {
    const problem = isFromBackend
      ? "Something went wrong on the server."
      : "The server's answer could not be read.";
    message = `${problem} ${MAY_BE_SAVED}`;
  } else if (isFromBackend && Array.isArray(payload.errors) && payload.errors.length > 0) {
    // Validation errors: show the first one, it is the most useful to read.
    message = payload.errors[0];
    details = payload.errors;
  } else if (isFromBackend && payload.message) {
    message = payload.message;
  }

  return new ApiError(message, status, details, { isRefused, isUncertain, isSignedOut });
}

// ------------------------------------------------------
// TOO MANY REQUESTS (HTTP 429)
// ------------------------------------------------------

// How long to wait when the server doesn't say it, and the longest wait we accept (in seconds).
const DEFAULT_COOLDOWN = 60;
const MAX_COOLDOWN = 600;

// Until this moment no request is sent. The limit counts all requests together,
// so sending any other request would only make the waiting longer.
let cooldownEndsAt = 0;

// The Retry-After header contains seconds ("30") or a date ("Fri, 25 Dec 2026 06:30:00 GMT").
function readRetryAfter(header) {
  let seconds = DEFAULT_COOLDOWN;
  if (header && /^\d+$/.test(header.trim())) {
    seconds = Number(header);
  } else if (header && !Number.isNaN(Date.parse(header))) {
    seconds = Math.ceil((Date.parse(header) - Date.now()) / 1000);
  }
  return Math.min(Math.max(seconds, 1), MAX_COOLDOWN);
}

function startCooldown(retryAfterHeader) {
  const endsAt = Date.now() + readRetryAfter(retryAfterHeader) * 1000;
  // Two requests can be refused at the same time. The longest wait counts.
  cooldownEndsAt = Math.max(cooldownEndsAt, endsAt);
}

function createRateLimitError() {
  const seconds = Math.ceil((cooldownEndsAt - Date.now()) / 1000);
  let waitingTime = seconds === 1 ? "1 second" : `${seconds} seconds`;
  if (seconds > 90) {
    waitingTime = `${Math.ceil(seconds / 60)} minutes`;
  }
  return new ApiError(
    `Too many requests in a short time. Please wait ${waitingTime}, then try again.`,
    429,
    []
  );
}

// Only for tests: each test starts without a waiting time.
export function resetCooldown() {
  cooldownEndsAt = 0;
}

// ------------------------------------------------------
// WHO IS SIGNED IN
// The browser stores the login in a cookie that JavaScript can't read.
// Here we only remember whose tasks this page shows.
// ------------------------------------------------------

// Every login makes a new object, so we can recognize late answers to an older login.
let currentSession = { userId: null, onSignedOut: null };

// user: the signed-in user, or null after signing out.
// onSignedOut is called when the backend says that the session has ended.
export function setSession(user, onSignedOut = null) {
  currentSession = { userId: user ? user.id : null, onSignedOut };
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

// One saved task, category or subtask.
function isRecord(data) {
  return typeof data?.id === "string";
}

// The one place where fetch() is called.
// Every backend response looks like { success, data?, message?, errors? }.
// options.isExpectedData checks "data", so an incomplete answer never counts as saved.
// options.isRepeatable: a POST that changes no tasks and can be repeated without harm, so its
// errors don't warn about saved changes.
async function request(path, options = {}) {
  if (Date.now() < cooldownEndsAt) {
    throw createRateLimitError();
  }

  const method = options.method || "GET";
  const isWrite = method !== "GET" && !options.isRepeatable;

  // Without a network, a change is not even sent. So this is the only connection problem
  // after which we know that nothing was saved.
  if (isWrite && !navigator.onLine) {
    throw new ApiError(CANNOT_REACH_SERVER, 0, []);
  }

  const session = currentSession;
  const fetchOptions = {
    method,
    // Also send the login cookie when the backend has another address (local development).
    credentials: "include",
    // Proves that the request comes from our own website (see csrfProtection.js in the backend).
    headers: { "X-TaskFlow-Request": "1" },
  };
  if (session.userId) {
    // Lets the backend refuse the request when another tab has switched to another account.
    fetchOptions.headers["X-TaskFlow-User"] = session.userId;
  }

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
    // A 429 answer can come from a firewall as JSON, HTML or plain text.
    // We show our own message, so its body doesn't matter.
    if (response.status !== 429) {
      payload = await readPayload(response);
    }
  } catch {
    if (controller.signal.aborted) {
      throw createTimeoutError(isWrite);
    }
    throw createConnectionError(isWrite, response !== undefined);
  } finally {
    clearTimeout(timeoutId);
  }

  if (response.status === 429) {
    startCooldown(response.headers.get("Retry-After"));
    throw createRateLimitError();
  }

  const hasExpectedData = !options.isExpectedData || options.isExpectedData(payload?.data);
  if (!response.ok || payload?.success !== true || !hasExpectedData) {
    const error = createAnswerError(isWrite, response.status, payload);
    // An answer to an earlier login says nothing about the current one.
    if (error.isSignedOut && session === currentSession) {
      session.onSignedOut?.();
    }
    throw error;
  }

  return payload;
}

// ------------------------------------------------------
// SIGNING IN AND OUT
// ------------------------------------------------------

// Returns the signed-in user, or null when nobody is signed in.
export async function fetchCurrentUser() {
  try {
    const payload = await request("/auth/me", { isExpectedData: isRecord });
    return payload.data;
  } catch (error) {
    if (error.isSignedOut) {
      return null;
    }
    throw error;
  }
}

// Returns the random value that Google has to put into the next ID token.
export async function fetchNonce() {
  const payload = await request("/auth/nonce", {
    isExpectedData: (data) => typeof data?.nonce === "string",
  });
  return payload.data.nonce;
}

// credential: the ID token from Google. Returns the user.
export async function signIn(credential) {
  const payload = await request("/auth/google", {
    method: "POST",
    body: { credential },
    isRepeatable: true,
    isExpectedData: isRecord,
  });
  return payload.data;
}

export async function signOut() {
  await request("/auth/logout", { method: "POST", isRepeatable: true });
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
  const payload = await request(path, { isExpectedData: Array.isArray });
  return payload.data;
}

export async function createTask(taskData) {
  const payload = await request("/tasks", {
    method: "POST",
    body: taskData,
    isExpectedData: isRecord,
  });
  return payload.data;
}

export async function updateTask(taskId, changes) {
  const payload = await request(`/tasks/${taskId}`, {
    method: "PATCH",
    body: changes,
    isExpectedData: isRecord,
  });
  return payload.data;
}

export async function deleteTask(taskId) {
  await request(`/tasks/${taskId}`, { method: "DELETE" });
}

// ------------------------------------------------------
// CATEGORIES
// ------------------------------------------------------

export async function fetchCategories() {
  const payload = await request("/categories", { isExpectedData: Array.isArray });
  return payload.data;
}

export async function createCategory(categoryData) {
  const payload = await request("/categories", {
    method: "POST",
    body: categoryData,
    isExpectedData: isRecord,
  });
  return payload.data;
}

export async function updateCategory(categoryId, changes) {
  const payload = await request(`/categories/${categoryId}`, {
    method: "PATCH",
    body: changes,
    isExpectedData: isRecord,
  });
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
    isExpectedData: isRecord,
  });
  return payload.data;
}

export async function updateSubtask(subtaskId, changes) {
  const payload = await request(`/subtasks/${subtaskId}`, {
    method: "PATCH",
    body: changes,
    isExpectedData: isRecord,
  });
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
