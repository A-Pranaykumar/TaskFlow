// Gives the app fake backend answers. No real request is ever sent.
import { vi } from "vitest";

const API_BASE_URL = "http://taskflow-test.invalid/api";

let unexpectedRequests = [];

// The default for every request: remember it and fail.
export async function blockRequest(url, options = {}) {
  const requestName = `${options.method || "GET"} ${url}`;
  unexpectedRequests.push(requestName);
  throw new Error(`Blocked request: ${requestName}`);
}

// Returns the blocked requests and clears the list for the next test.
export function takeUnexpectedRequests() {
  const requests = unexpectedRequests;
  unexpectedRequests = [];
  return requests;
}

function createResponse(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

function getRequestName(url, options = {}) {
  return `${options.method || "GET"} ${url.replace(API_BASE_URL, "")}`;
}

// Prepares answers for one test. An answer is the data itself, or a function
// that receives the request body and returns the data:
//   mockApi({
//     "GET /tasks": [makeTask()],
//     "POST /tasks": (body) => makeTask({ id: "new-task", ...body }),
//     "DELETE /tasks/task-1": () => apiError(404, "Task not found"),
//     "GET /categories": failToConnect,
//   });
// All other requests stay blocked.
export function mockApi(answers) {
  window.fetch.mockImplementation(async (url, options = {}) => {
    const requestName = getRequestName(url, options);
    if (!Object.hasOwn(answers, requestName)) {
      return blockRequest(url, options);
    }

    let data = answers[requestName];
    if (typeof data === "function") {
      const body = options.body ? JSON.parse(options.body) : undefined;
      data = await data(body, options.signal);
    }

    if (data?.isRateLimited) {
      return createRateLimitResponse(data);
    }
    if (data?.isStrange) {
      return {
        ...createResponse(data.status),
        json: async () => JSON.parse(data.bodyText),
      };
    }
    if (data?.isError) {
      return createResponse(data.status, data.payload);
    }
    // The same shape as every answer from the real backend.
    return createResponse(200, { success: true, data });
  });
}

// An answer in which the backend refuses the request.
export function apiError(status, message, errors) {
  return { isError: true, status, payload: { success: false, message, errors } };
}

// An answer that did not come from our backend, or that is damaged.
// bodyText is what the browser receives, for example a login page (HTML) or broken JSON.
export function strangeAnswer(status, bodyText = "<!doctype html><h1>Secret details</h1>") {
  return { isStrange: true, status, bodyText };
}

// An answer of a firewall that received too many requests.
// retryAfter is the value of the Retry-After header. bodyText can be JSON, HTML or plain text.
export function tooManyRequests(retryAfter, bodyText = "Too Many Requests") {
  return { isRateLimited: true, retryAfter, bodyText };
}

function createRateLimitResponse({ retryAfter, bodyText }) {
  return {
    ok: false,
    status: 429,
    headers: new Headers(retryAfter === undefined ? {} : { "Retry-After": retryAfter }),
    // Fails for HTML and plain text, like a real response.
    json: async () => JSON.parse(bodyText),
  };
}

// Acts as if the device has no network at all, or has one again.
export function setOnline(isOnline) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(isOnline);
}

// An answer that behaves as if the connection failed. The browser doesn't say when that
// happened, so the server may have received the request. With setOnline(false)
// the app doesn't even send a change.
export function failToConnect() {
  throw new TypeError("Failed to fetch");
}

// An answer that never comes. Like the real fetch(), it only stops when it is cancelled.
export function neverAnswer(body, signal) {
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  });
}

// Returns the body of every request with this name, for example:
//   expect(getRequestBodies("PATCH /tasks/task-1")).toEqual([{ title: "New" }]);
export function getRequestBodies(requestName) {
  return window.fetch.mock.calls
    .filter(([url, options]) => getRequestName(url, options) === requestName)
    .map(([, options]) => (options?.body ? JSON.parse(options.body) : undefined));
}
