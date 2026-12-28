// The login page stays usable while it is open for a long time or in several tabs.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import LoginScreen from "../../src/components/LoginScreen.jsx";
import { apiError, failToConnect, getRequestBodies, mockApi } from "../helpers/mockApi.js";
import { mockGoogle } from "../helpers/mockGoogle.js";
import { setTabVisible } from "../helpers/setTabVisible.js";
import { TEST_USER } from "../helpers/testData.js";

const HOUR = 60 * 60 * 1000;

let google;
let onSignedIn;
// What the backend knows. Another tab can change it at any time.
let backend;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  google = mockGoogle();
  onSignedIn = vi.fn();
  backend = { user: null, nonce: "nonce-1" };
});

afterEach(() => {
  vi.useRealTimers();
});

async function passTime(milliseconds = 10) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
}

async function openLoginScreen(answers = {}) {
  mockApi({
    "GET /auth/me": () => backend.user || apiError(401, "Please sign in"),
    "GET /auth/nonce": () => ({ nonce: backend.nonce }),
    "POST /auth/google": TEST_USER,
    ...answers,
  });
  const view = render(<LoginScreen onSignedIn={onSignedIn} />);
  await passTime();
  return view;
}

async function returnToTab() {
  setTabVisible(false);
  setTabVisible(true);
  await passTime();
}

function countRequests(name) {
  return getRequestBodies(name).length;
}

function getGoogleButton() {
  return screen.getByRole("button", { name: "Continue with Google" });
}

test("opening the page asks only for what the button needs", async () => {
  await openLoginScreen();

  expect(getGoogleButton()).toBeInTheDocument();
  expect(window.fetch).toHaveBeenCalledOnce();
  expect(google.initialize).toHaveBeenCalledOnce();
});

test("returning to the tab continues with the login of another tab", async () => {
  await openLoginScreen();
  backend.user = TEST_USER;

  await returnToTab();

  expect(onSignedIn).toHaveBeenCalledExactlyOnceWith(TEST_USER);
  // Google is not needed any more.
  expect(countRequests("GET /auth/nonce")).toBe(1);
  expect(google.initialize).toHaveBeenCalledOnce();
});

test("returning to the tab replaces a random value that was used or has expired", async () => {
  await openLoginScreen();
  backend.nonce = "nonce-2";

  await returnToTab();

  expect(google.initialize).toHaveBeenCalledTimes(2);
  expect(google.initialize.mock.lastCall[0].nonce).toBe("nonce-2");
  expect(screen.getAllByRole("button")).toHaveLength(1);
});

test("the button is not prepared again while its random value still works", async () => {
  await openLoginScreen();

  await returnToTab();
  await returnToTab();

  expect(google.initialize).toHaveBeenCalledOnce();
  expect(google.renderButton).toHaveBeenCalledOnce();
});

test("several quick returns ask the backend only once", async () => {
  const answer = Promise.withResolvers();
  await openLoginScreen({ "GET /auth/me": () => answer.promise });

  await returnToTab();
  await returnToTab();

  expect(countRequests("GET /auth/me")).toBe(1);
  answer.resolve(apiError(401, "Please sign in"));
  await passTime();
  expect(countRequests("GET /auth/nonce")).toBe(2);
});

test("a visible page renews the random value before it expires after an hour", async () => {
  await openLoginScreen();

  await passTime(HOUR - 1);

  expect(countRequests("GET /auth/nonce")).toBe(2);
});

test("a hidden page sends nothing until the user returns", async () => {
  await openLoginScreen();
  setTabVisible(false);

  await passTime(12 * HOUR);
  expect(window.fetch).toHaveBeenCalledOnce();

  backend.nonce = "nonce-2";
  setTabVisible(true);
  await passTime();
  expect(google.initialize.mock.lastCall[0].nonce).toBe("nonce-2");
});

test("nothing keeps running after the page was closed", async () => {
  const { unmount } = await openLoginScreen();
  const requestCount = window.fetch.mock.calls.length;

  unmount();
  await returnToTab();
  await passTime(2 * HOUR);

  expect(vi.getTimerCount()).toBe(0);
  expect(window.fetch).toHaveBeenCalledTimes(requestCount);
});

test("a problem while renewing keeps the button that is already there", async () => {
  await openLoginScreen({ "GET /auth/me": failToConnect });

  await returnToTab();

  expect(getGoogleButton()).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("returning to the tab also repairs a page that could not be prepared", async () => {
  const nonceAnswers = [failToConnect, () => ({ nonce: "nonce-1" })];
  await openLoginScreen({ "GET /auth/nonce": () => nonceAnswers.shift()() });
  expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server");

  await returnToTab();

  expect(getGoogleButton()).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test.each([
  ["finds the new login", TEST_USER],
  ["was answered before the login", apiError(401, "Please sign in")],
])("a running check that %s does not disturb a login", async (description, lateAnswer) => {
  const check = Promise.withResolvers();
  await openLoginScreen({ "GET /auth/me": () => check.promise });
  await returnToTab();

  fireEvent.click(getGoogleButton());
  await passTime();
  check.resolve(lateAnswer);
  await passTime();

  expect(onSignedIn).toHaveBeenCalledExactlyOnceWith(TEST_USER);
  // Asking again could bring back the random value that the login has just used up.
  expect(countRequests("GET /auth/nonce")).toBe(1);
});

test.each([
  ["another tab used the random value for its own login", () => apiError(401, "Bad token")],
  ["the answer got lost after the login had worked", failToConnect],
])("the user doesn't have to repeat the login when %s", async (description, answer) => {
  await openLoginScreen({ "POST /auth/google": answer });
  backend.user = TEST_USER;

  fireEvent.click(getGoogleButton());
  await passTime();

  expect(onSignedIn).toHaveBeenCalledExactlyOnceWith(TEST_USER);
  expect(countRequests("POST /auth/google")).toBe(1);
  expect(google.initialize).toHaveBeenCalledOnce();
});

test("a refused account is explained, whoever is signed in elsewhere", async () => {
  await openLoginScreen({ "POST /auth/google": () => apiError(403, "Please use @gmail.com.") });
  backend.user = TEST_USER;
  backend.nonce = "nonce-2";

  fireEvent.click(getGoogleButton());
  await passTime();

  expect(screen.getByRole("alert")).toHaveTextContent("Please use @gmail.com.");
  expect(onSignedIn).not.toHaveBeenCalled();
  expect(google.initialize.mock.lastCall[0].nonce).toBe("nonce-2");
});

test("the backend's own explanation is shown when Google can't be asked", async () => {
  const message = "Google sign-in is not available right now. Please try again later.";
  await openLoginScreen({ "POST /auth/google": () => apiError(503, message) });

  fireEvent.click(getGoogleButton());
  await passTime();

  expect(screen.getByRole("alert")).toHaveTextContent(message);
  expect(screen.getByRole("alert")).not.toHaveTextContent("saved");
});

test("a delayed Google result after the login page unmounts must not reopen the account", async () => {
  const view = await openLoginScreen();
  const originalCallback = google.initialize.mock.lastCall[0].callback;
  view.unmount();
  originalCallback({ credential: "late" });
  await passTime();
  expect(countRequests("POST /auth/google")).toBe(0);
  expect(onSignedIn).not.toHaveBeenCalled();
});

test("a replaced Google button cannot submit a stale credential", async () => {
  await openLoginScreen();
  const previous = google.initialize.mock.lastCall[0].callback;
  backend.nonce = "nonce-2";
  await returnToTab();

  previous({ credential: "old" });
  await passTime();
  expect(countRequests("POST /auth/google")).toBe(0);
  expect(onSignedIn).not.toHaveBeenCalled();

  fireEvent.click(getGoogleButton());
  await passTime();
  expect(onSignedIn).toHaveBeenCalledExactlyOnceWith(TEST_USER);
});

test("a late sign-in response cannot reopen the app after leaving the login screen", async () => {
  const answer = Promise.withResolvers();
  const view = await openLoginScreen({ "POST /auth/google": () => answer.promise });
  fireEvent.click(getGoogleButton());
  await passTime();
  expect(countRequests("POST /auth/google")).toBe(1);

  view.unmount();
  answer.resolve(TEST_USER);
  await passTime();
  expect(onSignedIn).not.toHaveBeenCalled();
});
