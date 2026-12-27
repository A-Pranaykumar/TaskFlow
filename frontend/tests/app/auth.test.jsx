// Signing in and out, sessions that end, and switching between accounts.
import { beforeEach, describe, expect, test } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AuthGate from "../../src/components/AuthGate.jsx";
import {
  apiError,
  failToConnect,
  getRequestBodies,
  mockApi,
  strangeAnswer,
} from "../helpers/mockApi.js";
import { mockGoogle } from "../helpers/mockGoogle.js";
import { TEST_USER, makeTask } from "../helpers/testData.js";

const BEN = { id: "user-2", email: "ben@gmail.com", name: "Ben" };
const SAVE_TASK = "PATCH /tasks/task-1";

let google;
let backend;

beforeEach(() => {
  google = mockGoogle();
});

// A small fake backend with one task per user.
// backend.user is the signed-in user. Change it to end the session or to switch accounts.
// backend.nextUser is the account that the user chooses at Google.
function startBackend({ user = null, answers = {} } = {}) {
  let nonceCount = 0;
  backend = { user, nextUser: TEST_USER };

  function forSignedInUser(getData) {
    return (body) => (backend.user ? getData(body) : apiError(401, "Please sign in"));
  }

  mockApi({
    "GET /auth/me": forSignedInUser(() => backend.user),
    "GET /auth/nonce": () => {
      nonceCount += 1;
      return { nonce: `nonce-${nonceCount}` };
    },
    "POST /auth/google": () => {
      backend.user = backend.nextUser;
      return backend.user;
    },
    "POST /auth/logout": () => {
      backend.user = null;
      return {};
    },
    "GET /tasks": forSignedInUser(() => [makeTask({ title: `Task of ${backend.user.name}` })]),
    "GET /categories": forSignedInUser(() => []),
    [SAVE_TASK]: forSignedInUser((changes) => makeTask({ title: "Task of Asha Rao", ...changes })),
    ...answers,
  });
}

async function openTaskFlow(options) {
  startBackend(options);
  const user = userEvent.setup();
  render(<AuthGate />);
  if (options?.user) {
    await screen.findByText(`Task of ${options.user.name}`);
  }
  return user;
}

function findGoogleButton() {
  return screen.findByRole("button", { name: "Continue with Google" });
}

function queryLoginPage() {
  return screen.queryByRole("dialog", { name: /^Welcome (to TaskFlow|back)$/ });
}

async function clickSignOut(user) {
  await user.click(screen.getByRole("button", { name: "Account" }));
  await user.click(screen.getByRole("button", { name: "Sign out" }));
}

// Writes a description. It is saved a moment after the last letter.
async function writeDescription(user, text) {
  await user.click(screen.getByText("Task of Asha Rao"));
  await user.type(screen.getByLabelText("Description"), text);
}

describe("signing in", () => {
  test("shows only the login page when nobody is signed in", async () => {
    await openTaskFlow();

    expect(await findGoogleButton()).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Welcome to TaskFlow" })).toBeInTheDocument();
    expect(queryLoginPage()).toHaveTextContent("Make room for what matters.");
    expect(queryLoginPage()).toHaveTextContent("Sign in with your personal Gmail account.");
    expect(queryLoginPage()).toHaveTextContent("Only you can see your tasks.");
    expect(google.initialize).toHaveBeenCalledWith(expect.objectContaining({ nonce: "nonce-1" }));
    expect(getRequestBodies("GET /tasks")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
  });

  test("opens the app after choosing an account, and stores nothing in the browser", async () => {
    const user = await openTaskFlow();

    await user.click(await findGoogleButton());

    expect(await screen.findByText("Task of Asha Rao")).toBeInTheDocument();
    expect(queryLoginPage()).not.toBeInTheDocument();
    expect(getRequestBodies("POST /auth/google")).toEqual([{ credential: "google-token" }]);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/token|asha/i);
  });

  test("shows that it is working while the backend checks the account", async () => {
    const answer = Promise.withResolvers();
    const user = await openTaskFlow({ answers: { "POST /auth/google": () => answer.promise } });

    await user.click(await findGoogleButton());
    expect(await screen.findByText("Signing you in…")).toBeInTheDocument();

    answer.resolve(apiError(403, "Please use a personal Google account."));
    expect(await screen.findByRole("alert")).toHaveTextContent("personal Google account");
    expect(screen.queryByText("Signing you in…")).not.toBeInTheDocument();
  });

  test.each([
    ["the account is refused", () => apiError(403, "Please use @gmail.com."), "use @gmail.com"],
    ["the token is refused", () => apiError(401, "Bad token"), "could not confirm this sign-in"],
    ["the answer is unreadable", () => strangeAnswer(200), "did not finish"],
    ["there is no connection", failToConnect, "Check your connection and try again."],
  ])("explains it when %s, and can try again", async (description, answer, message) => {
    const answers = [answer, () => TEST_USER];
    const user = await openTaskFlow({
      answers: {
        "POST /auth/google": () => answers.shift()(),
        "GET /tasks": [],
        "GET /categories": [],
      },
    });

    await user.click(await findGoogleButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(message);

    // Each random value works only once.
    await waitFor(() => expect(google.initialize).toHaveBeenCalledTimes(2));
    expect(google.initialize.mock.lastCall[0].nonce).toBe("nonce-2");
    await user.click(await findGoogleButton());
    expect(await screen.findByRole("button", { name: "Add task" })).toBeInTheDocument();
  });

  test("can try again when the button could not be prepared", async () => {
    const answers = [failToConnect, () => ({ nonce: "nonce-1" })];
    const user = await openTaskFlow({ answers: { "GET /auth/nonce": () => answers.shift()() } });

    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server");
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await findGoogleButton()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("screen readers skip the example tasks, which can't be used", async () => {
    await openTaskFlow();
    await findGoogleButton();

    expect(screen.getByText("Water the plants").closest("[aria-hidden='true']")).not.toBeNull();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  test("the login page can't be closed with Escape", async () => {
    await openTaskFlow();
    await findGoogleButton();
    const loginPage = queryLoginPage();

    // fireEvent returns false when the browser's own reaction was prevented.
    expect(fireEvent(loginPage, new Event("cancel", { cancelable: true }))).toBe(false);

    // Some browsers close it anyway.
    loginPage.close();
    fireEvent(loginPage, new Event("close"));
    expect(loginPage).toHaveAttribute("open");
  });
});

describe("opening the page again", () => {
  test("continues a session that is still valid", async () => {
    await openTaskFlow({ user: TEST_USER });

    expect(queryLoginPage()).not.toBeInTheDocument();
    expect(google.initialize).not.toHaveBeenCalled();
  });

  test("can try again when the backend doesn't answer", async () => {
    const answers = [failToConnect, () => TEST_USER];
    const user = await openTaskFlow({
      answers: {
        "GET /auth/me": () => answers.shift()(),
        "GET /tasks": [],
        "GET /categories": [],
      },
    });

    expect(await screen.findByText("TaskFlow could not be opened")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("button", { name: "Add task" })).toBeInTheDocument();
  });
});

describe("the account menu", () => {
  test("shows who is signed in", async () => {
    const user = await openTaskFlow({ user: TEST_USER });

    const button = screen.getByRole("button", { name: "Account" });
    expect(button).toHaveTextContent("AR");
    await user.click(button);

    const menu = screen.getByRole("group", { name: "Account" });
    expect(menu).toHaveTextContent("Asha Rao");
    expect(menu).toHaveTextContent("asha@gmail.com");
  });

  test("signs out and removes the tasks. The next user only gets their own", async () => {
    const user = await openTaskFlow({ user: TEST_USER });

    await clickSignOut(user);
    expect(await findGoogleButton()).toBeInTheDocument();
    expect(screen.queryByText("Task of Asha Rao")).not.toBeInTheDocument();

    backend.nextUser = BEN;
    await user.click(await findGoogleButton());
    expect(await screen.findByText("Task of Ben")).toBeInTheDocument();
    expect(screen.queryByText("Task of Asha Rao")).not.toBeInTheDocument();
    expect(window.fetch.mock.lastCall[1].headers["X-TaskFlow-User"]).toBe("user-2");
  });

  test("says when signing out did not work", async () => {
    const user = await openTaskFlow({
      user: TEST_USER,
      answers: { "POST /auth/logout": failToConnect },
    });

    await clickSignOut(user);

    expect(await screen.findByText("You are still signed in.")).toBeInTheDocument();
    expect(queryLoginPage()).not.toBeInTheDocument();
  });

  test("asks first when edits are not saved", async () => {
    const user = await openTaskFlow({ user: TEST_USER, answers: { [SAVE_TASK]: failToConnect } });
    await writeDescription(user, "Secret");
    await screen.findByText("Some changes aren't saved yet.", {}, { timeout: 3000 });
    await user.click(screen.getByRole("button", { name: "Close" }));

    await clickSignOut(user);
    const question = await screen.findByRole("dialog", { name: "Sign out without saving?" });
    expect(getRequestBodies("POST /auth/logout")).toHaveLength(0);

    await user.click(within(question).getByRole("button", { name: "Sign out" }));
    expect(await findGoogleButton()).toBeInTheDocument();
  });
});

describe("a session that ends while an edit is saved", () => {
  async function editWithoutSession() {
    const user = await openTaskFlow({ user: TEST_USER });
    backend.user = null;
    await writeDescription(user, "Two bottles");
    await screen.findByText(/Your session has ended. Sign in with the same/, {}, { timeout: 3000 });
    return user;
  }

  test("keeps the text and saves it after signing in again", async () => {
    const user = await editWithoutSession();
    expect(queryLoginPage()).toHaveTextContent("Unsaved edits are kept here.");
    expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);

    await user.click(await findGoogleButton());

    await waitFor(() => expect(getRequestBodies(SAVE_TASK)).toHaveLength(2));
    expect(getRequestBodies(SAVE_TASK)[1]).toEqual({ description: "Two bottles" });
    expect(queryLoginPage()).not.toBeInTheDocument();
    // The task details are still open.
    expect(screen.getByLabelText("Description")).toHaveValue("Two bottles");
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  test("never shows or sends the text to another account", async () => {
    const user = await editWithoutSession();

    backend.nextUser = BEN;
    await user.click(await findGoogleButton());

    expect(await screen.findByText("Task of Ben")).toBeInTheDocument();
    expect(screen.queryByLabelText("Description")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Two bottles")).not.toBeInTheDocument();
    expect(screen.queryByText("Task of Asha Rao")).not.toBeInTheDocument();
    expect(getRequestBodies(SAVE_TASK)).toHaveLength(1);
  });
});

test("a late answer for the previous account never appears in the next one", async () => {
  const lateTasks = Promise.withResolvers();
  const taskAnswers = [() => lateTasks.promise, () => [makeTask({ title: "Task of Ben" })]];
  const user = await openTaskFlow({
    answers: {
      "GET /auth/me": TEST_USER,
      "GET /tasks": () => taskAnswers.shift()(),
      "GET /categories": [],
    },
  });
  await screen.findByText("Loading tasks");

  await clickSignOut(user);
  backend.nextUser = BEN;
  await user.click(await findGoogleButton());
  await screen.findByText("Task of Ben");

  lateTasks.resolve([makeTask({ title: "Task of Asha Rao" })]);
  await lateTasks.promise;
  await new Promise((resolve) => setTimeout(resolve, 20));

  expect(screen.getByText("Task of Ben")).toBeInTheDocument();
  expect(screen.queryByText("Task of Asha Rao")).not.toBeInTheDocument();
});
