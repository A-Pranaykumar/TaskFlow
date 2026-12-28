# Testing TaskFlow

This document explains how TaskFlow is tested, how to run the tests, and what the results do and do not prove.

## Contents

- [Why we test](#why-we-test)
- [Testing architecture](#testing-architecture)
- [Kinds of tests](#kinds-of-tests)
- [Tools](#tools)
- [Folder structure and naming](#folder-structure-and-naming)
- [Running tests](#running-tests)
- [Coverage](#coverage)
- [Verified historical results](#verified-historical-results)
- [Mocking](#mocking)
- [Test isolation and safety](#test-isolation-and-safety)
- [What the tests cannot prove](#what-the-tests-cannot-prove)
- [Manual QA checklist](#manual-qa-checklist)

## Why we test

A test is a small program that checks another program. In TaskFlow, tests answer questions such as: "If I type quickly while the
connection breaks, is my last edit still there?" Checking this by hand after every change would be slow and unreliable.

Tests also document behavior. A test named "an old answer never overwrites a newer edit" states a rule that the code must keep.

## Testing architecture

```mermaid
flowchart TD
    subgraph FE["Frontend tests"]
        FT["Vitest and React Testing Library"] --> UI["Real React code in jsdom"]
        UI --> FakeFetch["Fake fetch: mockApi.js"]
    end

    subgraph BE["Backend tests"]
        BT["Vitest and Supertest"] --> EX["Real Express app"]
        EX --> FakePrisma["Fake Prisma: prismaMock.js"]
    end

```

**In simple English:** the frontend tests run the real React code, but the server answers are invented. The backend tests run the real
Express code with simulated database responses. Each suite stops at its mock. A separate preview check exercises
the complete path from the browser through Express to PostgreSQL.

## Kinds of tests

| Kind | Question | Example in TaskFlow |
| --- | --- | --- |
| Unit | Does one function work? | [parseTaskText.test.js](../frontend/tests/utils/parseTaskText.test.js) |
| Component | Does one piece of the UI work? | [TaskDetails.test.jsx](../frontend/tests/components/TaskDetails.test.jsx) |
| Hook | Does the saving logic work without a page? | [useTaskData.test.js](../frontend/tests/hooks/useTaskData.test.js) |
| API route | Does a request give the right answer? | [tasks.test.js](../backend/tests/routes/tasks.test.js) |
| Integration | Do several real parts work together? | Route tests use the real middleware, routes, controllers and validators |
| User journey | Can a user finish something in the whole app? | [app/tasks.test.jsx](../frontend/tests/app/tasks.test.jsx) |
| Smoke | Does the most basic path work at all? | [backend smoke test](../backend/tests/smoke.test.js), [frontend smoke test](../frontend/tests/smoke.test.jsx) |
| Regression | Does an earlier problem stay solved? | Tests of difficult cases, such as "a slow answer does not close a window that was opened later" in [failures.test.jsx](../frontend/tests/app/failures.test.jsx) |
| Configuration | Is the deployment setup safe? | [deployment.test.js](../backend/tests/deployment.test.js) |

Regression tests are not in a separate folder and are not marked. The message of commit `d2f0ac2` says that it added some. They sit next to
the feature that they protect.

**Example: a unit test.** One function, one input, one result:

```js
test("tomorrow can be in the next year", () => {
  expect(parseTaskText("Rest tomorrow", "2026-12-31").dateKey).toBe("2027-01-01");
});
```

**Example: an API route test.** A real request goes through the real Express app. Only the database is fake:

```js
test("returns 404 when the task does not exist", async () => {
  prismaMock.task.findUnique.mockResolvedValue(null);

  const response = await request(app).get(`/api/tasks/${TASK_ID}`);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ success: false, message: "Task not found" });
});
```

**Example: a user journey.** The test uses the app like a person, by names and labels:

```js
await user.click(screen.getByRole("button", { name: "Add task" }));
await user.keyboard("Call mum tomorrow 5pm{Enter}");

expect(await screen.findByText("Added to Tomorrow")).toBeInTheDocument();
```

## Tools

| Tool | Project | Responsibility |
| --- | --- | --- |
| Vitest | Both | Runs tests, compares results, creates mocks and fake timers |
| V8 coverage | Both | Measures which code was executed |
| Supertest | Backend | Sends requests to the Express app |
| React Testing Library | Frontend | Renders components and finds elements like a user |
| user-event | Frontend | Simulates clicks and typing |
| jest-dom | Frontend | Adds readable checks such as `toBeInTheDocument()` |
| jsdom | Frontend | A simulated browser page inside Node.js |

## Folder structure and naming

```text
backend/tests/
  setup.js              Safety checks, runs before every test file
  smoke.test.js         One request through the whole backend
  deployment.test.js    Checks vercel.json and the package scripts
  helpers/              Fake Prisma Client and test data
  routes/               API route tests
  unit/                 Validators, dates, settings, server start, errors

frontend/tests/
  setup.js              Blocks the network, adds missing browser features
  smoke.test.jsx        Loads the app and checks the groups
  themeInit.test.js     The script that prevents a flash of the wrong theme
  helpers/              Fake API, screen size, app rendering, test data
  api/                  Requests, timeouts and HTTP 429
  hooks/                The custom hooks
  utils/                Dates, parsing, sorting, groups, storage, scrolling
  components/           Single components
  app/                  User journeys and failures in the whole app
```

Conventions in the existing tests:

- Files end with `.test.js`, or `.test.jsx` when they contain JSX.
- Test names describe behavior in a full sentence, such as "returns 404 when the task does not exist".
- `describe` groups related tests, and `test.each` runs one test with several inputs.

## Running tests

Each project has its own tests. Run the commands inside `backend/` or `frontend/`.

| Command | Purpose |
| --- | --- |
| `npm test` | Run all tests once |
| `npm run test:watch` | Watch mode: run affected tests again after each change |
| `npm run test:coverage` | Run all tests and measure coverage |

The backend tests import the generated Prisma Client. After a fresh installation, run `npm run build` in `backend/` once.

To run one file, or tests with a certain name:

```bash
npx vitest run tests/routes/tasks.test.js
npx vitest run -t "Undo"
```

The Vitest suites use test settings and mocks. Follow the README separately for the backend build and local server setup.

## Coverage

Coverage measures which code was **executed** during the tests.

| Measure | Counts | Example |
| --- | --- | --- |
| Statements | Executed instructions | Was `return "overdue"` reached? |
| Branches | Each way through a decision | Was the `if` tested with yes **and** no? |
| Functions | Called functions | Was `deleteTask()` ever called? |
| Lines | Executed lines | Similar to statements |

Branches are often the most useful number, because untested error cases appear there.

**Reading a report.** `npm run test:coverage` prints a table. It also creates `coverage/index.html`, which you can open in a browser.
Red lines were never executed. Ask what could go wrong there, instead of only trying to raise the number.

**What is measured**

| Project | Included | Excluded |
| --- | --- | --- |
| Backend | `src/**/*.js` | `src/server.js` (only starts the server) and `src/config/prisma.js` (always replaced by a mock) |
| Frontend | `src/**/*.{js,jsx}` | `src/main.jsx` (only starts the app) |

**Coverage thresholds are not enabled.** Neither
[backend/vitest.config.js](../backend/vitest.config.js) nor [frontend/vitest.config.js](../frontend/vitest.config.js) defines a minimum. The
percentages below are **measurements**, not enforced rules. If coverage falls, the command still succeeds.

### Why 100% does not mean "no bugs"

- **Executed is not the same as correct.** A line can run while no check looks at its result.
- **Missing code cannot be covered.** If nobody thought of a case, there is no line that would appear in red.
- **Mocks can be wrong.** The backend has 100%, but the fake database accepts things that PostgreSQL might refuse.
- **Excluded files are not counted.** The file that creates the real database connection is one of them.

One example was two quick subtask ticks that both fail. The code for undoing a tick was covered, but the box still showed the wrong state,
because no test combined two failures. This is fixed and tested now.

## Verified historical results

### Production release 33b0a48

Both suites ran on the release archive with Node 24 and `npm run test:coverage -- --maxWorkers=2`.
Prisma Client generation, the Vite production build, lint and formatting checks passed.

| Suite | Tests passed | Files | Statements | Branches | Functions | Lines |
| --- | --- | --- | --- | --- | --- | --- |
| Backend | 361 | 15 | 100% | 100% | 100% | 100% |
| Frontend | 563 | 29 | 97.96% | 94.79% | 98.65% | 97.97% |

All 924 tests passed. Percentages apply to files included in each Vitest configuration.
The suites use a simulated browser, fake network responses and a mock database. Test Google sign-in on devices separately.

### Earlier preview 8ae39d1

The project owner measured the following results on 26 December 2026, before sign-in was added.

| | Backend | Frontend | Together |
| --- | --- | --- | --- |
| Tests passed | 268 | 398 | 666 |
| Test files | 13 | 25 | 38 |
| Statements | 100% | 97.49% | |
| Branches | 100% | 94.34% | |
| Functions | 100% | 98.11% | |
| Lines | 100% | 97.49% | |

At the same commit:

- The frontend lint and production build passed.
- Generating the Prisma Client passed.
- `npm audit` reported no known vulnerabilities in either project. New ones can become known at any time.

## Mocking

A **mock** is a controlled replacement for a real part. TaskFlow mocks only the outer borders and runs its own code for real.

### Prisma

[prismaMock.js](../backend/tests/helpers/prismaMock.js) replaces the Prisma Client. Each test prepares the answer it needs:

```js
prismaMock.category.findUnique.mockResolvedValue({ id: CATEGORY_ID });
prismaMock.task.create.mockRejectedValue(makePrismaError("P2003"));
```

This simulates a category that disappears just before a task is saved, which is hard to produce with a real database.

A call without a prepared answer makes the test fail. A forgotten database call can therefore not stay unnoticed.

### Fetch

[mockApi.js](../frontend/tests/helpers/mockApi.js) gives invented server answers:

```js
mockApi({
  "GET /tasks": [makeTask()],
  "GET /categories": failToConnect,
});
```

It can also simulate refused changes, HTTP 429, and a server that never answers. Requests without a prepared answer are blocked and
make the test fail.

### Test data

Factory functions create complete example objects. A test names only what matters to it:

```js
makeTask({ title: "Buy milk", status: "COMPLETED" });
```

They are in [backend testData.js](../backend/tests/helpers/testData.js) and
[frontend testData.js](../frontend/tests/helpers/testData.js).

### Time

"Today" and "overdue" depend on the clock, so many tests set a fixed time:

```js
vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00+05:30") });
```

The hook tests also control the timers. They can jump 600 ms or 15 seconds forward without waiting.

## Test isolation and safety

One test must never influence another, and no test may reach a real system.

| Protection | Where |
| --- | --- |
| Mocks are reset before each test (`mockReset`) | Both `vitest.config.js` files |
| Page, browser storage and the 429 waiting time are cleared | [frontend setup.js](../frontend/tests/setup.js) |
| Vite reads no `.env` file (`envDir: false`) | Both `vitest.config.js` files |
| `dotenv` is replaced, so the real `backend/.env` is not loaded | [backend setup.js](../backend/tests/setup.js) |
| Google's keys are replaced by a test key, so tokens are checked without a network | [googleToken.js](../backend/tests/helpers/googleToken.js) |
| Google's sign-in script is replaced by a fake button | [mockGoogle.js](../frontend/tests/helpers/mockGoogle.js) |
| `DATABASE_URL` is a dummy address on port 1 | [backend/vitest.config.js](../backend/vitest.config.js) |
| The tests stop if the address is not this dummy | [backend setup.js](../backend/tests/setup.js) |
| The API address ends in `.invalid`, which never exists | [frontend/vitest.config.js](../frontend/vitest.config.js) |

These protections overlap on purpose. If one is removed by accident, the others still protect the database.

## What the tests cannot prove

| Area | Not covered by automated tests | How to check today |
| --- | --- | --- |
| Real database | SQL, constraints, cascade deletion, sorting by PostgreSQL, real timeouts | Isolated development database |
| Migrations | Creating tables and upgrading an existing schema | Disposable database with a known migration history. Avoid the schema-only preview branch. |
| Frontend with backend | Whether both agree on every format | Preview deployment |
| Browser layout | Sizes, overlaps, colors, fonts, scrolling | Manual QA |
| Mobile | Touch, on-screen keyboard, safe areas | Real phones |
| Real network | Slow or changing connections | Browser developer tools |
| Google login | Google's real button, popup and tokens, and real cookies | Local app or preview, with two Google accounts |
| Production infrastructure | Vercel routing, headers, firewall, cold starts | Preview deployment |
| Load | Many users or many tasks | Not tested |

jsdom has no layout, so the setup replaces scrolling and dialogs with simple versions. Tests of these features check the logic, not
the real appearance.

**Recommended next steps** (not implemented): tests against a separate, temporary PostgreSQL database, and a few browser tests with a tool
such as Playwright.

## Manual QA checklist

Use test data only. Never test with the production database.

**Login**

- [ ] Sign in, reload the page, and sign out.
- [ ] Sign in with a second Google account. It must not see the tasks and categories of the first one.
- [ ] Try a company account. The login page must explain why it is refused.
- [ ] Open a task, delete the session cookie in the developer tools, and type a description. The login page appears. After signing in with
  the same account, the text must be saved.
- [ ] Open the login page in two tabs and sign in in the first one. The second tab must open the app when you return to it.

**Desktop**

- [ ] Add, edit, complete, reopen and delete a task.
- [ ] Undo adding, completing and reopening.
- [ ] Reload the page and check that the changes are still there.
- [ ] Type `Call mum tomorrow 5pm` and check the recognised date.
- [ ] In the Today view, remove the suggested day in a new task and type `Call mum tomorrow 5pm`. The date must be recognised.
- [ ] Create, rename and delete a category. Its tasks must stay.
- [ ] Add, tick, rename and delete subtasks.
- [ ] Try search, sorting, every view and folding groups.
- [ ] Use `N`, `/` and `Escape`, and complete a task with the keyboard only.
- [ ] Switch between Light, Dark and System.
- [ ] Turn off the network in the developer tools, edit a task, turn it on again and press Retry.
- [ ] Close the tab while an edit is not saved. The browser must warn you.
- [ ] Stop the backend while a new task is being added. The message must say "may not have been added", and Add task must ask before it sends
  the task again.

**Save recovery on a protected preview**

- [ ] With a simulated 429, edit an existing task and check that Retry sends no request before the wait ends.
- [ ] Edit the same task again. After the wait, retry and verify that the latest values survive a reload.
- [ ] For a failed creation, check that **Edit again** restores the title and date without creating a duplicate, and that
  closing the window again keeps the draft.
- [ ] Record simulated results separately from checks against a firewall configured to enforce 429.

**Mobile**

- [ ] Test at least one real phone, and widths near 600 px and 365 px.
- [ ] Open the task details. No button may be hidden by the on-screen keyboard.
- [ ] Check that text does not overlap and the page does not scroll sideways.
- [ ] Check that small buttons are easy to press.

**API**

- [ ] `GET /api/health` answers with `"database": "connected"`.
- [ ] `POST /api/tasks` without a title returns 400.
- [ ] `GET /api/tasks/:id` returns 404 for an unknown UUID and 400 for a malformed ID.
- [ ] Error answers contain no internal details.
- [ ] Deleting a task also removes its subtasks from the database.

**Deployment**

- [ ] Follow [Post-deployment verification](DEPLOYMENT.md#post-deployment-verification).
