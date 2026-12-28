# TaskFlow architecture

This document explains how TaskFlow is built, how data moves through it, and which trade-offs come with
the design. All diagrams show the **current** implementation unless a heading says otherwise.

## Contents

- [Overview](#overview)
- [Frontend](#frontend)
- [Backend](#backend)
- [Signing in](#signing-in)
- [The journey of a new task](#the-journey-of-a-new-task)
- [Saving edits with useTaskData](#saving-edits-with-usetaskdata)
- [HTTP 429 recovery](#http-429-recovery)
- [Error handling](#error-handling)
- [Configuration](#configuration)
- [Security boundaries](#security-boundaries)
- [Performance and scalability](#performance-and-scalability)
- [Engineering decisions and trade-offs](#engineering-decisions-and-trade-offs)
- [Known technical limitations](#known-technical-limitations)

## Overview

TaskFlow has three main layers. Each one talks only to its neighbour.

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Presentation | React, built with Vite | Shows tasks, reacts to the user, holds pending edits in memory |
| Application | Node.js with Express | Checks input, applies the rules, returns JSON |
| Data | PostgreSQL on Neon, through Prisma | Stores users, sessions, tasks, categories and subtasks |

The [README](../README.md#architecture) contains the high-level diagram, and
[DEPLOYMENT.md](DEPLOYMENT.md#deployment-architecture) shows how the layers run on Vercel.

The browser never talks to the database. It only knows the HTTP API described in [API.md](API.md).

## Frontend

### Frontend structure

| Folder | Contents |
| --- | --- |
| [src/App.jsx](../frontend/src/App.jsx) | The main component: page state, views, dialogs and shortcuts |
| [src/components](../frontend/src/components) | Visual building blocks, each with its own CSS file where needed |
| [src/hooks](../frontend/src/hooks) | Reusable stateful logic |
| [src/api/api.js](../frontend/src/api/api.js) | The only file that calls `fetch()` |
| [src/utils](../frontend/src/utils) | Mostly pure functions: dates, groups, sorting, text parsing, storage |

### Component hierarchy

```mermaid
flowchart TD
    main["main.jsx"] --> EB["ErrorBoundary"]
    EB --> Gate["AuthGate"]
    Gate --> Login["LoginScreen"]
    Gate --> App["App"]

    App --> Header["AppHeader"]
    App --> Banner["TodayBanner"]
    App --> Toolbar["ViewToolbar"]
    App --> List["TaskList"]
    App --> Dialogs["Dialogs, all built on Modal"]

    Header --> D1["Dropdown: sort, theme and account"]
    Toolbar --> D2["Dropdown: More views"]
    Toolbar --> Search["SearchBar"]
    Toolbar --> Notice["Notice"]

    List --> Empty["EmptyState"]
    List --> Group["TaskGroup"]
    Group --> Row["TaskRow"]
    Row --> Check["Checkbox"]

    Dialogs --> Add["AddTaskDialog"]
    Dialogs --> Details["TaskDetails with SaveIndicator"]
    Dialogs --> Cat["CategoryDialog"]
    Dialogs --> Confirm["ConfirmDialog"]
    Details --> Sub["SubtaskList"]
```

**In simple English:** an arrow means "renders". `AuthGate` shows the login page or the app. `App` owns the page. The header, banner, toolbar and list are always
there. The dialogs appear on top when needed. `SubtaskList` uses `Checkbox` as well, which is left out to keep the
picture small.

### Component responsibilities

| Component | Responsibility |
| --- | --- |
| `App` | Holds page state and connects user actions to the data hook |
| `ErrorBoundary` | Shows a reload message when a component crashes while rendering |
| `AuthGate` | Asks who is signed in, and shows the login page, the app or both on top of each other |
| `LoginScreen` | Google's button, loading state and error messages. Keeps the login working while the page stays open. |
| `AppHeader` | Search button, sort menu, theme menu, account menu |
| `TodayBanner` | Today's date and progress |
| `ViewToolbar` | View buttons, the More menu and Add task |
| `SearchBar`, `Notice` | Search field, and messages with actions such as Undo |
| `TaskList`, `TaskGroup`, `TaskRow` | Loading, error and empty states, groups, and single tasks |
| `AddTaskDialog` | New task form with date recognition |
| `TaskDetails`, `SubtaskList` | Editing a task and its checklist |
| `SaveIndicator` | "Saving…", "Saved", "Not confirmed" or "Not saved" |
| `CategoryDialog`, `ConfirmDialog` | Category form, and the "Are you sure?" question |
| `Modal`, `Dropdown`, `Checkbox`, `EmptyState` | Shared building blocks |

### Hooks

A hook is a function that gives a component state or behavior.

| Hook | Responsibility |
| --- | --- |
| [useTaskData](../frontend/src/hooks/useTaskData.js) | All tasks and categories, saving, retry and undoing refused changes |
| [useTheme](../frontend/src/hooks/useTheme.js) | Light, dark or system theme |
| [useMediaQuery](../frontend/src/hooks/useMediaQuery.js) | Tells a component whether a screen condition matches |
| [useIsMounted](../frontend/src/hooks/useIsMounted.js) | Tells code that waited for the server whether its form is still open |
| [useLeaveWarning](../frontend/src/hooks/useLeaveWarning.js) | Lets the browser warn before the page is closed while something is not saved |

### State management

TaskFlow uses React's own state. There is no Redux or similar library.

| Kind of state | Where | Example |
| --- | --- | --- |
| Server data | `useTaskData` | Tasks, categories, save status |
| Page state | `App` | Current view, search text, open dialog |
| Form drafts | The form component | Text that is being typed |
| Preferences | `localStorage` | Theme, sort order, folded groups |
| Calculated values | Not stored | Groups, counts, today's progress |

Each render derives these values from the tasks currently in memory. Other tabs can still have different data.

`App` also updates the current time every minute, so a task moves to Overdue while the page stays open.

### Client-server communication

Components call small functions such as `createTask()` in `api.js`, which all use one `request()` function. It:

1. stops immediately while a 429 waiting time is active,
2. sends JSON and cancels the request after 15 seconds,
3. turns every failure into an `ApiError` with a readable message, and
4. **never repeats a request by itself**, because repeating a POST could create a task twice.

A failed change is **uncertain** (`error.isUncertain`) when the server may have saved it after all: the connection broke, no answer
came in time, the answer was unreadable, or the server answered with 500 or higher. The browser does not say *when* a connection
broke. While it reports that the device has no network (`navigator.onLine`), `request()` therefore does not send changes at all. Only then
the message can say for sure that nothing was saved. Loading, signing in and signing out can be repeated
without harm, so their messages never mention saved changes.

The base address is chosen in this order: `VITE_API_URL`, then `http://localhost:5000/api` during development, then
`/api` on the same address when published.

## Backend

### Backend structure

| File or folder | Responsibility |
| --- | --- |
| [app.js](../backend/src/app.js) | Builds and exports the Express app. Never starts a server. |
| [server.js](../backend/src/server.js), [startServer.js](../backend/src/startServer.js) | Start and stop the standalone server for local use |
| [routes](../backend/src/routes) | Connect a method and path to a controller |
| [controllers](../backend/src/controllers) | Check the request, use the database, send the answer |
| [middleware/errorHandler.js](../backend/src/middleware/errorHandler.js) | Turns errors into safe answers |
| [middleware/csrfProtection.js](../backend/src/middleware/csrfProtection.js), [middleware/requireUser.js](../backend/src/middleware/requireUser.js) | Refuse forged requests and requests without a login |
| [utils](../backend/src/utils) | Validators, date rules for India time, cookies, sessions and the check of Google's token |
| [config](../backend/src/config) | Checked settings, and the shared Prisma Client |

Separating `app.js` from `server.js` lets the tests and Vercel import the app without opening a port.

### Request lifecycle

```mermaid
flowchart TD
    Req["HTTP request"] --> Helmet["helmet: security headers"]
    Helmet --> Cors["cors: allowed websites"]
    Cors --> Csrf{"csrfProtection: from our website?"}
    Csrf -- "No" --> Forged["403"]
    Csrf -- "Yes" --> Json["express.json: read the body, max 100 KB"]
    Json --> User{"requireUser: valid session?"}
    User -- "No" --> SignIn["401"]
    User -- "Yes" --> Router{"Does a route match?"}
    Router -- "No" --> NotFound["notFoundHandler: 404"]
    Router -- "Yes" --> Validate{"Controller: is the input valid?"}
    Validate -- "No" --> Bad["400 with error messages"]
    Validate -- "Yes" --> Prisma["Prisma Client"]
    Prisma --> DB[("PostgreSQL")]
    DB --> Send["JSON answer"]
    Json -. "unreadable body" .-> EH["errorHandler: safe error answer"]
    Prisma -. "database error" .-> EH
```

The diagram follows a typical API request. The health check and auth router come before the global session check. The auth router applies `requireUser` to `GET /api/auth/me` directly. Invalid JSON can fail before routing. Checking whether a related
record exists requires a database query. Dotted arrows show errors. Express 5 forwards errors from async controllers to `errorHandler`
automatically, so the controllers need no repeated `try/catch`. The health check is the exception: it catches its own
error to return 503.

The order matters. `helmet` comes first, so even error answers carry the security headers. The error handler comes last,
because Express looks for it after the place where the error happened.

### Controllers

| Controller | Handles |
| --- | --- |
| [authController](../backend/src/controllers/authController.js) | Signing in and out |
| [taskController](../backend/src/controllers/taskController.js) | Tasks, filters, sorting, `completedAt` |
| [subtaskController](../backend/src/controllers/subtaskController.js) | Subtasks of a task |
| [categoryController](../backend/src/controllers/categoryController.js) | Categories, duplicate names, task counts |
| [dashboardController](../backend/src/controllers/dashboardController.js) | Six counts at the same time |
| [healthController](../backend/src/controllers/healthController.js) | Server and database check |

There is no separate service layer. The controllers contain validation, rules and database calls. This is easy to
follow at the current size. Every query contains the ID of the signed-in user. When the rules grow, moving them into
services would avoid repetition.

### Validation strategy

Validation uses small hand-written functions in [validators.js](../backend/src/utils/validators.js), not a library. The
main ideas are:

- **Allowlist:** only known fields are accepted. A client cannot set `completedAt`.
- **All problems at once:** the answer lists every error.
- **Strict dates:** a time zone is required, and 30 February is rejected.
- **No silent correction,** apart from trimming spaces and writing colors in uppercase.

[DATABASE.md](DATABASE.md#where-data-is-validated) compares the checks in each layer.

### Prisma and the database connection

[config/prisma.js](../backend/src/config/prisma.js) creates one Prisma Client per running backend. All controllers share
it, and with it one pool of connections. Creating a client per request would quickly use up the available connections.

Connecting may take 10 seconds, and so may each query. When stopped, the local server finishes running requests and
then closes the connections, for at most 10 seconds.

## Signing in

```mermaid
sequenceDiagram
    actor User
    participant Page as LoginScreen
    participant Google
    participant API as Express
    participant DB as PostgreSQL

    Page->>API: GET /api/auth/nonce
    API-->>Page: Random value, also stored in a cookie
    User->>Google: Continue with Google, choose an account
    Google-->>Page: ID token that contains the random value
    Page->>API: POST /api/auth/google with the ID token
    API->>API: Check signature, client ID, expiry, nonce and @gmail.com
    API->>DB: Find or create the user, save the hash of a new session token
    API-->>Page: User, and the session token in an HttpOnly cookie
    Page->>API: GET /api/tasks, the browser adds the cookie
    API->>DB: Find the session, then only this user's tasks
    API-->>Page: Tasks
```

**In simple English:** Google confirms who the user is with a signed note, the ID token. The backend checks the note once and then hands
out its own entry ticket, the session cookie. From then on, the ticket alone decides whose tasks are loaded.

[AuthGate.jsx](../frontend/src/components/AuthGate.jsx) handles what happens afterwards:

| Situation | What happens |
| --- | --- |
| Reload | `GET /api/auth/me` finds the user again |
| The session ends | The login page covers the app, which stays in memory with all unsaved edits |
| The same user signs in again | The app loads its data again and sends the waiting edits |
| Another user signs in | React builds a new app (`key={user.id}`). Everything of the previous user is gone, and waiting changes are not sent. |
| Another tab signs in with the same account | When the user returns to this tab, `LoginScreen` asks `GET /api/auth/me`, and the app continues without Google |
| Another tab switches the account | The old tab names its user in `X-TaskFlow-User`. The backend answers 401, and the tab shows the login page. Signing out in the old tab leaves the other account signed in. |

**The random value of a login** (the *nonce*) works once and for one hour, and all tabs share it. `LoginScreen` therefore renews the
login when the user returns to the tab, and every 50 minutes while the page is visible. It first asks if somebody is signed in, then for
the random value. Google's button is only drawn again when that value is new. After a failed login it checks the session as well, because
another tab may have used the value, or only the answer got lost. A hidden page sends nothing.

## The journey of a new task

The user types "Call mum tomorrow 5pm" and presses Add task.

```mermaid
sequenceDiagram
    actor User
    participant UI as AddTaskDialog and App
    participant Hook as useTaskData
    participant Server as Express API
    participant DB as PostgreSQL

    User->>UI: Submit "Call mum tomorrow 5pm"
    UI->>UI: Parse title and due date
    UI->>Hook: createTask with title and dueDate
    Hook->>Server: POST /api/tasks via api.js
    Server->>Server: Validate and trim
    Server->>DB: prisma.task.create
    DB-->>Server: Saved task with ID
    Server-->>Hook: 201 with the task
    Hook->>Hook: Add the task to the list
    Hook-->>UI: Return the task
    UI-->>User: Close dialog and show View and Undo
```

**In simple English:** the dialog understands the text, the API saves it, and only then does the task appear.

Step by step:

1. **Recognise.** [parseTaskText.js](../frontend/src/utils/parseTaskText.js) splits the text into the title "Call mum",
   tomorrow's date and 17:00.
2. **Convert.** `buildDueDateIso()` turns this India time into UTC.
3. **Send.** `api.js` sends `{ "title": "Call mum", "dueDate": "2026-12-26T11:30:00.000Z" }`. In this example, today is
   25 December 2026.
4. **Check.** The controller trims the title, checks the date and rejects unknown fields.
5. **Store.** Prisma creates the UUID and saves the row in PostgreSQL. The missing status and priority get their defaults, `PENDING` and
   `MEDIUM`.
6. **Answer.** The API returns the complete task with 201.
7. **Show.** The hook adds it to the list. `App` opens its group and shows "Added to Tomorrow".

**Creating is not optimistic.** The app waits, because only the server knows the ID that later edits need. If creating
fails, the window keeps the text. The page also shows a message with "Edit again" and "Discard", in case the user has
closed the window. When the failure is uncertain, adding the task again first needs a confirmation, and the list is loaded again.

## Saving edits with useTaskData

[useTaskData.js](../frontend/src/hooks/useTaskData.js) is the most complex part of TaskFlow. It shows edits immediately
and tracks pending changes separately from the last server response.

### Which actions are optimistic

An **optimistic update** shows a change before the server confirms it.

| Action | Optimistic? | If it fails |
| --- | --- | --- |
| Edit, complete or reopen a task | Yes | Kept for retry, or undone when refused |
| Tick a subtask | Yes | After the last answer, the box shows what was really saved |
| Create a task, category or subtask | No | The form keeps the text |
| Delete anything, rename a subtask, edit a category | No | Nothing changes, and a message appears |

### What the hook remembers

| Name | Contents | Purpose |
| --- | --- | --- |
| `tasks` | Tasks as shown on screen | Rendering |
| `confirmedTasksRef` | Last version confirmed by the server | Return point for refused edits |
| `unsavedChangesRef` | Changed fields per task | Keep pending edits in this tab |
| `failedEditsRef` | The pending edit per task that failed last | Never repeat a failed edit without a new edit or Retry |
| `deletedCategoryIdsRef`, `categoryDeletionRef` | Deleted categories and the running deletion | Remove a deleted category from edits and late answers |
| `saveTimersRef` | One timer per task | Debouncing |
| `runningSavesRef` | One running save per task | Keep requests in order |
| `deletingTaskIdsRef` | Tasks that are being deleted | Stop pointless saves |
| `startedWritesRef`, `runningWritesRef` | Counters of changes | Detect outdated lists |

Most of these are *refs*. A ref is a value that changes immediately and does not cause a new render. State would only be
up to date after the next render, which is too late for this bookkeeping.

### Autosave

```mermaid
sequenceDiagram
    actor User
    participant Editor as TaskDetails
    participant Hook as useTaskData
    participant Server as API

    User->>Editor: Types "Buy m"
    Editor->>Hook: saveTaskChanges, delay 600 ms
    Hook-->>User: New title visible, "Saving…"
    User->>Editor: Types "ilk"
    Editor->>Hook: saveTaskChanges, delay 600 ms
    Hook->>Hook: Cancel the old timer, start a new one
    Note over Hook: 600 ms without typing
    Hook->>Server: PATCH title "Buy milk"
    User->>Editor: Sets priority to High
    Editor->>Hook: saveTaskChanges, no delay
    Note over Hook: A save is running, so this edit waits
    Server-->>Hook: 200, saved task
    Hook->>Server: PATCH priority HIGH
    Server-->>Hook: 200, saved task
    Hook-->>User: "Saved" for 2.5 seconds
```

**In simple English:** typing restarts a short timer, so one request is sent instead of one per letter. If a save is
already running, the next edit waits for its turn.

**Debouncing** is this waiting until the user pauses. Text and date fields use 600 ms. Status, priority and category are
single choices, so they are sent without a delay.

**Pending edits** are combined per task. If the title and priority change within the delay, one request contains both.
Only changed fields are sent, so an edit in one field does not overwrite another field.

**Concurrent requests.** Each task has at most one running save. Different tasks can save at the same time. Subtask
requests use one shared queue, so ticking a box twice reaches the server in the right order.

### Outdated answers

An answer can arrive late and contain old data. There are three protections:

| Danger | Protection |
| --- | --- |
| An old save answer overwrites a newer edit | Saves run one after another, and waiting edits are placed on top of each answer |
| An old list arrives after a newer one | Each load is marked as cancelled when a newer one starts |
| A list was read before a change, but arrives after it | The write counters notice this. The list is ignored and loaded again when all changes are finished. |

### When a save fails

```mermaid
sequenceDiagram
    actor User
    participant Hook as useTaskData
    participant Server as API

    User->>Hook: Changes the title
    Hook-->>User: New title visible
    Hook->>Server: PATCH title
    alt Not a real refusal: no connection, timeout, 401, 403, 429, 5xx or an unreadable answer
        Hook->>Hook: Keep the edit in unsavedChangesRef
        Hook-->>User: "Not confirmed" with a Retry button
        User->>Hook: Presses Retry after any required wait
        Hook->>Server: PATCH with the kept edit
        Server-->>Hook: 200, saved task
        Hook-->>User: "Saved"
    else Refused by the backend, such as 400 or 404
        Server-->>Hook: Error message
        Hook->>Hook: Go back to the confirmed version
        Hook-->>User: Old value and the reason
        Hook->>Server: GET tasks and categories
    end
```

**In simple English:** the hook asks one question: did our own backend understand the edit and say no? Only then is trying
again pointless, so it goes back to the last saved version and explains why. In every other case it keeps the edit and offers Retry.
`api.js` answers this question with `error.isRefused`.

| Result | Treated as | What happens |
| --- | --- | --- |
| No network, so the change was not sent (status 0) | Temporary | Keep, offer Retry |
| Another connection problem (status 0) | Uncertain | Keep, offer Retry, load the list again |
| No answer within 15 seconds | Uncertain | Keep, offer Retry, load the list again |
| 429 | Temporary | Keep, offer Retry, explain the waiting time |
| 500 or higher | Uncertain | Keep, offer Retry, load the list again |
| 408 | Temporary | Keep, offer Retry |
| 401 | Not signed in | Keep, show the login page, send again after signing in with the same account |
| 403 | Not allowed | Keep, offer Retry, explain. Never sent again automatically. |
| Success status, but HTML, broken JSON or missing data | Uncertain | Keep, offer Retry, load the list again |
| Another 4xx without the JSON format of the backend | Unknown | Keep, offer Retry |
| Another 4xx with `success: false` from the backend | Refused | Roll back, explain, load the list again |

Further details:

- **Retry is always manual**, except after signing in again. A new edit to the same task also sends the kept edit.
- **Newer edits win.** If the same field changed twice, the newest value is kept.
- **Rollback is partial.** Only the refused edit is undone. Newer edits that are still waiting stay on screen.
- **Uncertain failures load the list again.** The server may have saved the change. The change itself is never repeated automatically.
- **Foreign text is never shown.** Only messages in the JSON format of the backend reach the user. HTML pages do not.
- **Deleted categories.** The backend refuses a whole request when its category is missing. So a deleted category is removed from
  waiting edits. If a save was already on its way, its other fields are sent once more without the category. The backend's answer
  decides, because a category that was deleted on another device is still in the list of this page. The user then sees the reason,
  and the list is loaded again.
- **Changes from another device.** The fields in `TaskDetails` keep their own drafts. Every edit is immediately part of the task, so a
  value that differs from the draft came from the server, and the field shows it. A name that was just erased and a date that is
  not complete yet stay until the user leaves the field.
- **Erased titles.** `TaskDetails` remembers the last complete title. When the user erases everything, `restoreTitle()` drops the
  half-erased title, or sends the complete one if the server may already have the half-erased one.
- **Closing the tab.** The browser warns while an edit is not saved, while any other change is being sent or waits for its turn (such as
  ticked subtasks), or while a new task that could not be added is on the page. Signing out asks in the same situations.

### Deleting while a save is running

1. The waiting timer is stopped, and the task is marked as "being deleted".
2. The client waits for the running save to settle. A timeout can leave the outcome on the server uncertain.
3. The DELETE request is sent.
4. **Success, or 404 from the backend:** the task and its waiting edits are removed. A 404 means that it was already gone, which is
   what the user wanted. A 404 page of the hosting platform does not count. Subtasks and categories follow the same rule.
5. **Another error:** the task stays, and the dialog shows the reason. Waiting edits are saved after all. An edit that had
   already failed waits for Retry.

## HTTP 429 recovery

The Vercel firewall is configured to return HTTP 429 when requests exceed its limit. Frontend tests simulate this
response. Recovery against the actual firewall remains a separate check.

```mermaid
flowchart TD
    A["An existing task edit gets 429"] --> B["Read Retry-After"]
    B --> C["Set the waiting time: 60 s by default, 1 to 600 s"]
    C --> D["Show: Please wait N seconds"]
    D --> E["Keep pending edits in this tab"]
    E --> F{"Retry or edit the same task?"}
    F -- "Too early" --> G["Nothing is sent, the remaining time is shown"]
    G --> F
    F -- "After the waiting time" --> H["Send the request"]
    H -- "Accepted" --> I["Saved"]
    H -- "429 again" --> B
```

The wait applies to new API requests in this tab. When the wait ends, pressing **Retry** or editing the same
task sends its pending changes. The timer alone never resends the edit.

- Reloading the page discards changes held only in memory.
- For a failed creation, **Edit again** opens the draft. It stays on the page until it was added or discarded.
- A failed subtask tick rolls back. Tick it again after the wait.
- `Retry-After` can contain seconds or a date. Both are understood.
- If two requests are refused, the longer waiting time counts.
- The waiting time is kept in memory. Another tab or a reload does not know about it.

## Error handling

| Where | What it does |
| --- | --- |
| `errorHandler.js` | Known errors become clear messages. Unknown ones are logged and return a general 500 message. |
| `api.js` | Turns network, timeout and server errors into `ApiError` |
| `useTaskData.js` | Decides between keeping and undoing an edit |
| `App.jsx` and forms | Show the message where the user is, and on the page if the window was closed |
| `ErrorBoundary.jsx` | Replaces a crashed page with a reload button |

**Async behavior.** Both sides use `async` and `await`. In the backend, work that is independent runs together with
`Promise.all`, such as the six dashboard counts. In the frontend, tasks and categories load together, but edits to one task
run in order.

There is no external error monitoring. Unexpected backend errors go to the server log only.

## Configuration

[settings.js](../backend/src/config/settings.js) reads and checks all backend variables in one place. If one is wrong, the
app stops at the start with a clear message that never shows the value.

- Locally, `dotenv` reads `backend/.env`. On Vercel, variables come from the dashboard.
- `VERCEL_ENV=preview` gets the same strict rules as production, because previews are on the internet too.
- Frontend variables starting with `VITE_` are built into the public website. They must never contain secrets.

See [DEPLOYMENT.md](DEPLOYMENT.md#environment-variables) for the full list.

## Security boundaries

| Boundary | Protection today |
| --- | --- |
| Internet to deployment | Vercel Authentication, outside the application |
| Browser to API | Session cookie, protection against forged requests, input validation, body limit, CORS, security headers |
| API to database | Secret connection string, parameterised queries by Prisma, and encryption when the address contains `sslmode=require`, as in the example file. The code does not enforce it. |
| User to user | Every query contains the owner from the session |

See [SECURITY.md](../SECURITY.md) for details.

## Performance and scalability

What helps today:

- One request loads tasks with their categories and subtasks.
- Filtering, sorting and changing views happen in the browser, without a request.
- Debouncing reduces the number of saves.
- Indexes support lookups by category, by status with due date, and by parent task.

What limits growth:

| Limit | Effect | Possible next step |
| --- | --- | --- |
| `GET /api/tasks` returns everything | Slower with thousands of tasks | Pagination, or loading completed tasks separately |
| All rows are rendered | Long lists cost browser time | Show only visible rows |
| Text search has no index | Slower API search on large tables | A PostgreSQL text index |
| Each backend instance has its own pool | Many instances need many connections | Neon's pooled address, as `.env.example` recommends, and limits per instance |
| No live updates | A second tab shows old data until it reloads | Reload when the tab becomes active |

No load test has been done, so no maximum number of users or tasks is known.

## Engineering decisions and trade-offs

> **How to read this section.** The repository shows *what* was built, but not always *why*. The reasons below are
> **engineering analysis** based on the code. They are not a record of the author's original motivation.

### React

- **Problem:** many parts of the page must change together. Completing a task changes the row, group, counts and banner.
- **Current approach:** function components with React 19 state. One class component, `ErrorBoundary`, because React has no
  hook for this.
- **Benefits:** the page is calculated from the state, so its parts agree with each other.
- **Limitations:** more JavaScript in the browser, and timing problems with async work need care.
- **Alternatives:** Vue, Svelte, or plain JavaScript.
- **Reconsider when:** the first page must be readable without JavaScript. Then server rendering would be useful.

### Component-based architecture

- **Problem:** one large page file would be hard to read and test.
- **Current approach:** small components receive data and functions through props.
- **Benefits:** `Modal`, `Dropdown` and `Checkbox` are reused, and components are tested alone.
- **Limitations:** `App.jsx` connects everything and is large. It passes many props down.
- **Alternatives:** React context, or splitting `App` into feature containers.
- **Reconsider when:** a new page or feature makes `App.jsx` hard to change safely.

### Custom hooks

- **Problem:** saving logic mixed into visual components would be hard to follow.
- **Current approach:** `useTaskData` owns the data, and components only call its functions.
- **Benefits:** the most difficult logic is in one place and tested without a page.
- **Limitations:** `useTaskData` has many responsibilities and refs, so it needs careful reading.
- **Alternatives:** TanStack Query or SWR, which provide caching and retry. Per-task ordering and merging of edits would still
  need custom code.
- **Reconsider when:** more kinds of data need the same loading and caching behavior.

### Vite

- **Problem:** browsers need bundled, optimised files, and developers need fast feedback.
- **Current approach:** Vite with the React plugin and almost no configuration.
- **Benefits:** quick start, and Vitest shares its technology.
- **Limitations:** it creates a browser-only application, without server rendering.
- **Alternatives:** Next.js, or another bundler such as Parcel.
- **Reconsider when:** server rendering or file-based routing is needed.

### Node.js and Express

- **Problem:** the browser must not have the database password, so a server is needed in between.
- **Current approach:** an Express 5 JSON API in JavaScript.
- **Benefits:** one language for the whole project, little hidden behavior, and automatic handling of async errors.
- **Limitations:** Express gives no structure for validation, login or API documentation.
- **Alternatives:** Fastify, NestJS, or Vercel Functions without Express.
- **Reconsider when:** the number of endpoints and rules needs a stricter structure.

### PostgreSQL

- **Problem:** tasks, categories and subtasks are related, and the relations must stay correct.
- **Current approach:** five tables with foreign keys, enums and indexes.
- **Benefits:** the database itself prevents a subtask without a task.
- **Limitations:** changes to the structure need migrations.
- **Alternatives:** SQLite for one user on one computer, or MongoDB for less structured data.
- **Reconsider when:** the data is no longer relational. Nothing suggests this today.

### Prisma

- **Problem:** hand-written SQL is flexible, but repetitive.
- **Current approach:** one schema file, a generated client and SQL migrations.
- **Benefits:** readable queries, values are sent as parameters, and structure changes are recorded.
- **Limitations:** a generation step, an extra layer to learn, and less control over the SQL.
- **Alternatives:** Drizzle, Knex, or the `pg` package directly.
- **Reconsider when:** important queries cannot be expressed well, or are too slow.

### Neon

- **Problem:** a deployed app needs a hosted database, with separate data for each environment.
- **Current approach:** Neon with development, preview and production branches.
- **Benefits:** no server to maintain, built-in pooling and easy branches.
- **Limitations:** a sleeping database needs time to wake up, the app depends on an external service, and branches can have an
  empty migration history. See [DATABASE.md](DATABASE.md#risk-existing-tables-with-an-empty-migration-history).
- **Alternatives:** Supabase, Amazon RDS, or a self-hosted PostgreSQL.
- **Reconsider when:** cost, location or wake-up time becomes a problem. It is standard PostgreSQL, so moving is possible.

### Vercel Services

- **Problem:** two applications must work together on one address.
- **Current approach:** one Vercel project with a `frontend` and a `backend` service.
- **Benefits:** no cross-origin setup, one deployment for both, and previews.
- **Limitations:** Services was described as beta when the
  [original plan](deployment-plan.md) was written, and the configuration is specific to Vercel.
- **Alternatives:** two separate projects, or a container on another platform.
- **Reconsider when:** the backend needs long-running work, or the beta feature changes.

The Express app itself does not depend on Vercel. `npm start` runs it as a normal server.

### Vitest

- **Problem:** changes to the saving logic can easily break something else.
- **Current approach:** Vitest in both projects, with React Testing Library and Supertest.
- **Benefits:** one test tool to learn, fast runs, and built-in mocks and fake timers.
- **Limitations:** the simulated browser, jsdom, has no real layout.
- **Alternatives:** Jest, or the Node.js test runner. Playwright would add real browser tests.
- **Reconsider when:** it does not need replacing, but browser tests should be added.

### Optimistic updates

- **Problem:** waiting for the network after every small edit feels slow.
- **Current approach:** show the edit at once and keep a confirmed version to return to.
- **Benefits:** the app reacts immediately, even on a slow connection.
- **Limitations:** much more code, and a short time in which the screen can be wrong.
- **Alternatives:** wait for each answer, as creating and deleting already do.
- **Reconsider when:** an action must be certain before the user sees it, such as a payment.

### Why use autosave?

- **Problem:** users forget to press Save.
- **Current approach:** save automatically, 600 ms after the last change for text.
- **Benefits:** no Save button and little lost work.
- **Limitations:** no Cancel for edits, more requests, and the user must be told the status.
- **Alternatives:** a Save button, or drafts in browser storage.
- **Reconsider when:** several people edit the same task. Then conflicts must be detected.

### Mocked database testing

- **Problem:** tests with a real database are slower and could damage real data.
- **Current approach:** backend tests replace the Prisma Client with a fake one.
- **Benefits:** fast, repeatable and safe. Rare errors are easy to simulate.
- **Limitations:** SQL, constraints, migrations and timeouts are **not** tested. The ownership tests check the conditions of each query, not
  the database's answer.
- **Alternatives:** a temporary PostgreSQL container or a separate Neon branch for tests.
- **Reconsider when:** other people start to use TaskFlow, because ownership errors would expose private data.

See [TESTING.md](TESTING.md#what-the-tests-cannot-prove) for the consequences.

## Known technical limitations

These points were found by reading the code.

| Topic | Detail |
| --- | --- |
| Refused status stays | After a refused edit, the details show "Not saved" until the next edit of that task, even when the reason is no longer visible |
| Last minute of the day | A date-only task is due at 23:59:00, so it can become overdue shortly before midnight. A code comment says that this happens only "once the day is over". |
| Drafts live in memory only | Unsaved edits and failed new tasks are lost after a reload. The browser only warns. |
| Uncertain creation | After an uncertain failure the user can still submit the same task again. The app asks first, but the API has no key that detects a repeated creation. |
| Last change wins | Two tabs can overwrite each other's change to the same field without a warning |
| Slow requests | One API request can run several queries of up to 10 seconds each. The browser stops after 15 seconds, although the server may continue. |
| Fixed time zone | India time is fixed in the frontend and the backend |
| Unused parts | `fetchDashboardStats()` in `api.js`, and the star flag of the API, have no place in the current UI |
