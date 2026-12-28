# TaskFlow API

The TaskFlow backend is a JSON API built with Express. This document lists every endpoint that exists in the
code. All IDs and data in the examples are invented.

## Contents

- [Overview](#overview)
- [Endpoint summary](#endpoint-summary)
- [Request and response format](#request-and-response-format)
- [Status codes](#status-codes)
- [Tasks](#tasks)
- [Subtasks](#subtasks)
- [Categories](#categories)
- [Dashboard](#dashboard)
- [Health](#health)
- [Rate limiting](#rate-limiting)
- [Application errors and platform errors](#application-errors-and-platform-errors)
- [Differences between the API and the UI](#differences-between-the-api-and-the-ui)

## Overview

| Topic | Value |
| --- | --- |
| Local base URL | `http://localhost:5000/api` |
| Deployed base URL | `/api` on the same address as the website |
| Format | JSON in both directions |
| Largest request body | 100 KB |
| API version | No version in the path |
| Login | Google account, then a session cookie |

**Same origin when deployed.** The website and the API share one address, so the browser needs no cross-origin
permission. See [Deployment](DEPLOYMENT.md#request-rewrites).

**Login needed.** Every route except `/api/health` and `/api/auth/*` returns 401 without a valid session. A user only
sees their own records. A record of another user gives the same 404 as a record that does not exist. The owner always comes
from the session: a `userId` in the body is refused as an unknown field. See [Signing in](#signing-in).

## Endpoint summary

| Method | Path | Purpose | Used by the current UI |
| --- | --- | --- | --- |
| GET | `/api/auth/nonce` | Start a login | Yes |
| POST | `/api/auth/google` | Sign in with a Google ID token | Yes |
| GET | `/api/auth/me` | Get the signed-in user | Yes |
| POST | `/api/auth/logout` | Sign out | Yes |
| GET | `/api/tasks` | List tasks, with optional filters | Yes, without filters |
| GET | `/api/tasks/:id` | Get one task | No |
| POST | `/api/tasks` | Create a task | Yes |
| PATCH | `/api/tasks/:id` | Change a task | Yes |
| DELETE | `/api/tasks/:id` | Delete a task and its subtasks | Yes |
| GET | `/api/tasks/:taskId/subtasks` | List the subtasks of a task | No |
| POST | `/api/tasks/:taskId/subtasks` | Create a subtask | Yes |
| PATCH | `/api/subtasks/:id` | Rename or tick a subtask | Yes |
| DELETE | `/api/subtasks/:id` | Delete a subtask | Yes |
| GET | `/api/categories` | List categories | Yes |
| POST | `/api/categories` | Create a category | Yes |
| PATCH | `/api/categories/:id` | Rename or recolor a category | Yes |
| DELETE | `/api/categories/:id` | Delete a category and keep its tasks | Yes |
| GET | `/api/dashboard/stats` | Count tasks | No |
| GET | `/api/health` | Check the server and the database | No |

Unmatched application routes return 404 with `"Route not found"`, or 401 when nobody is signed in. CORS middleware can answer a browser's
`OPTIONS` preflight request before it reaches the controller.

## Request and response format

Send the header `X-TaskFlow-Request: 1` with every POST, PATCH and DELETE request. Without it, the answer is 403. Other
websites cannot add this header, which [protects against forged requests](../SECURITY.md#forged-requests).

The optional header `X-TaskFlow-User` names the user whose tasks the page shows. If somebody else is signed in by now, for
example in another tab, the answer is 401. It is only compared and never decides who the user is.

Send `Content-Type: application/json` with every body. Without it, Express does not read the body, and the
answer is 400.

A typical successful response for a single resource has this shape. The health endpoint has a separate format.

```json
{ "success": true, "data": {} }
```

List responses also contain a `count`. A validation response can report several problems together.

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": ["title is required and cannot be empty"]
}
```

Most other errors contain `success` and `message`. A failed [health check](#get-apihealth) returns status and database fields instead.

General rules:

- Unknown body fields and unknown query parameters are **rejected**, not ignored.
- Text is trimmed: spaces at the start and end are removed before saving.
- Null characters (code 0) in text are rejected, because PostgreSQL cannot store them.
- Resource paths expect UUIDs. For example, `GET /api/tasks/:id` returns 400 for a malformed ID and 404 for a missing task.
  An unknown `categoryId` in a task creation or update returns 400.
- PATCH changes only the fields you send. An empty object returns 400.

## Status codes

| Code | Meaning in this API |
| --- | --- |
| 200 | Success |
| 201 | Created |
| 400 | Invalid input, invalid JSON, invalid ID, or a related record that does not exist |
| 401 | Nobody is signed in, the session has ended, or Google's token is not valid |
| 403 | The Google account is not allowed, or the request did not come from the TaskFlow website |
| 404 | The record or route does not exist, or the record belongs to another user |
| 409 | You already have a category with this name |
| 413 | The body is larger than 100 KB |
| 415 | The body uses an unknown text encoding |
| 500 | Unexpected error. Details appear only in the server log. |
| 503 | Health check: the database cannot be reached. Login: Google's public keys cannot be loaded. |

These errors can happen on any endpoint, so they are not repeated below:

| Situation | Code | `message` |
| --- | --- | --- |
| Invalid JSON | 400 | `Request body contains invalid JSON` |
| Broken address, such as `/api/tasks/%` | 400 | `Request address is not valid` |
| Body too large | 413 | `Request body is too large` |
| Other unreadable request | 4xx | `Request could not be read` |
| Unexpected or database error | 500 | `Something went wrong on the server` |

They are created in [errorHandler.js](../backend/src/middleware/errorHandler.js).

## Signing in

Files: [authRoutes.js](../backend/src/routes/authRoutes.js),
[authController.js](../backend/src/controllers/authController.js),
[requireUser.js](../backend/src/middleware/requireUser.js),
[auth.test.js](../backend/tests/routes/auth.test.js).

### GET /api/auth/nonce

Returns a random value for the next login and stores it in a cookie for one hour. Google writes it into the ID token.
Asking again before it was used returns the same value and starts a new hour. Every login attempt uses it up.

```json
{ "success": true, "data": { "nonce": "RANDOM-VALUE" } }
```

### POST /api/auth/google

Body: `{ "credential": "ID-TOKEN-FROM-GOOGLE" }`. The first login creates the user. The answer sets the session cookie.

```json
{
  "success": true,
  "data": { "id": "44444444-4444-4444-8444-444444444444", "email": "asha@gmail.com", "name": "Asha" }
}
```

| Situation | Code |
| --- | --- |
| `credential` is missing or not a text | 400 |
| Wrong signature, client ID, issuer or nonce, or the token has expired | 401 |
| The address is not verified, does not end with `@gmail.com`, or belongs to a company account | 403 |
| Google's public keys cannot be loaded | 503 |

### GET /api/auth/me

Returns the signed-in user in the same format, or 401.

### POST /api/auth/logout

Deletes the session and its cookie. Also returns 200 when nobody is signed in.

If `X-TaskFlow-User` names somebody else than the user of the session, the answer is also 200, but the session and its cookie stay.
Another tab has then signed in with another account, which already ended the session of the page that asks.

## Tasks

Files: [taskRoutes.js](../backend/src/routes/taskRoutes.js),
[taskController.js](../backend/src/controllers/taskController.js),
[validators.js](../backend/src/utils/validators.js),
[tasks.test.js](../backend/tests/routes/tasks.test.js).

### The task object

```json
{
  "id": "3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d",
  "title": "Call the dentist",
  "description": null,
  "status": "PENDING",
  "priority": "HIGH",
  "isStarred": false,
  "dueDate": "2026-12-28T11:30:00.000Z",
  "completedAt": null,
  "createdAt": "2026-12-26T06:00:00.000Z",
  "updatedAt": "2026-12-26T06:00:00.000Z",
  "categoryId": "7a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  "category": {
    "id": "7a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    "name": "Health",
    "color": "#0E9F9A"
  },
  "subtasks": [
    {
      "id": "b4c5d6e7-1234-4abc-9def-0123456789ab",
      "title": "Find the phone number",
      "isCompleted": false,
      "createdAt": "2026-12-26T06:05:00.000Z",
      "taskId": "3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d"
    }
  ],
  "isOverdue": false
}
```

`isOverdue` is calculated for each answer and is not stored. `category` is `null` without a category. Subtasks
are sorted from oldest to newest.

### Task fields you can send

| Field | Type | Create | Rules |
| --- | --- | --- | --- |
| `title` | string | Required | 1 to 200 characters after trimming |
| `description` | string or null | Optional | Up to 5,000 characters. Empty text becomes `null`. |
| `status` | string | Optional | `PENDING` (default), `IN_PROGRESS`, `COMPLETED` |
| `priority` | string | Optional | `LOW`, `MEDIUM` (default), `HIGH`, `URGENT` |
| `isStarred` | boolean | Optional | Default `false` |
| `dueDate` | string or null | Optional | ISO date-time **with a time zone**, such as `2026-12-28T17:00:00+05:30`. The day in India must be from 2000-01-01 to 2099-12-31. |
| `categoryId` | string or null | Optional | ID of an existing category |

All fields are optional in a PATCH. `completedAt`, `createdAt` and `updatedAt` are managed by the server, and
sending them returns 400. Impossible dates such as 30 February are rejected.

### GET /api/tasks

Lists all matching tasks. There is **no pagination**: every match is returned.

| Query parameter | Values | Meaning |
| --- | --- | --- |
| `search` | Up to 200 characters | Text in the title or description, ignoring case |
| `status` | A task status | Exact match |
| `priority` | A task priority | Exact match |
| `categoryId` | An ID, or `none` | `none` finds tasks without a category |
| `view` | `today`, `upcoming`, `overdue`, `starred` | See below |
| `sortBy` | `createdAt` (default), `dueDate`, `priority` | Sort field |
| `order` | `asc`, `desc` | Default is `asc` for `dueDate` and `desc` for the others |

All parameters are optional. A task must match all of them. Sending the same parameter twice returns 400.

| View | Condition, using India time |
| --- | --- |
| `today` | Due today, with any status |
| `upcoming` | Due tomorrow or later, with any status |
| `overdue` | Due before now and not completed |
| `starred` | `isStarred` is true |

When sorting by `dueDate`, tasks without a date come last. Tasks with the same value are sorted newest first.

Example request:

```http
GET /api/tasks?view=today&sortBy=priority
```

Example answer, with the task shortened:

```json
{
  "success": true,
  "count": 1,
  "data": [{ "id": "3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d", "title": "Call the dentist" }]
}
```

The real answer contains [complete task objects](#the-task-object).

Errors: 400 `Invalid query parameters`, with a list such as
`["order must be asc or desc"]`.

### GET /api/tasks/:id

Returns one task.

```http
GET /api/tasks/3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d
```

Answer: 200 with `{ "success": true, "data": <task object> }`.

Errors: 400 `Invalid task ID`, 404 `Task not found`.

### POST /api/tasks

Creates a task. Only `title` is required.

```http
POST /api/tasks
Content-Type: application/json

{
  "title": "Call the dentist",
  "dueDate": "2026-12-28T17:00:00+05:30"
}
```

Answer: 201 with the complete saved task.

```json
{
  "success": true,
  "data": {
    "id": "3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d",
    "title": "Call the dentist",
    "description": null,
    "status": "PENDING",
    "priority": "MEDIUM",
    "isStarred": false,
    "dueDate": "2026-12-28T11:30:00.000Z",
    "completedAt": null,
    "createdAt": "2026-12-26T06:00:00.000Z",
    "updatedAt": "2026-12-26T06:00:00.000Z",
    "categoryId": null,
    "category": null,
    "subtasks": [],
    "isOverdue": false
  }
}
```

The date comes back in UTC. It is the same moment. A task created with `"status": "COMPLETED"` gets a
`completedAt` time immediately.

Errors: 400 `Validation failed`, 400 `Category not found`. If the category disappears just before saving, the
answer is 400 `A related record does not exist`.

> POST is not repeatable without consequences: sending it twice creates two tasks. The API has no protection
> against duplicates. After a timeout, a broken connection or an answer of 500 or higher, check the list before submitting again.

### PATCH /api/tasks/:id

Changes one or more fields.

```http
PATCH /api/tasks/3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d
Content-Type: application/json

{ "status": "COMPLETED" }
```

Answer: 200 with the complete updated task.

The server keeps `completedAt` in step with the status:

| Change | `completedAt` |
| --- | --- |
| Any other status to `COMPLETED` | Set to the current time |
| `COMPLETED` to any other status | Cleared |
| `COMPLETED` again | The first time is kept |
| Between two other statuses | Stays empty |
| A request without `status` | Unchanged |

Send `null` for `description`, `dueDate` or `categoryId` to remove the value.

Errors: 400 `Invalid task ID`, 400 `Validation failed`, 400 `Category not found`, 404 `Task not found`. If the
task is deleted just before saving, the answer is 404 `Record not found`.

### DELETE /api/tasks/:id

Permanently deletes a task. The database deletes its subtasks as well.

```http
DELETE /api/tasks/3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d
```

```json
{
  "success": true,
  "message": "Task deleted",
  "data": { "id": "3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d" }
}
```

Errors: 400 `Invalid task ID`, 404 `Task not found`.

## Subtasks

Files: [subtaskRoutes.js](../backend/src/routes/subtaskRoutes.js),
[subtaskController.js](../backend/src/controllers/subtaskController.js),
[subtasks.test.js](../backend/tests/routes/subtasks.test.js).

| Field | Type | Create | Rules |
| --- | --- | --- | --- |
| `title` | string | Required | 1 to 200 characters after trimming |
| `isCompleted` | boolean | Optional | Default `false` |

The parent task comes from the URL. Sending `taskId` in the body returns 400.

### GET /api/tasks/:taskId/subtasks

Lists the subtasks of one task, oldest first.

```http
GET /api/tasks/3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d/subtasks
```

```json
{
  "success": true,
  "count": 1,
  "data": [
    {
      "id": "b4c5d6e7-1234-4abc-9def-0123456789ab",
      "title": "Find the phone number",
      "isCompleted": false,
      "createdAt": "2026-12-26T06:05:00.000Z",
      "taskId": "3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d"
    }
  ]
}
```

Errors: 400 `Invalid task ID`, 404 `Task not found`.

### POST /api/tasks/:taskId/subtasks

```http
POST /api/tasks/3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d/subtasks
Content-Type: application/json

{ "title": "Find the phone number" }
```

Answer: 201 with `{ "success": true, "data": <subtask> }`, in the form shown above.

Errors: 400 `Invalid task ID`, 400 `Validation failed`, 404 `Task not found`.

### PATCH /api/subtasks/:id

Renames, ticks or unticks a subtask.

```http
PATCH /api/subtasks/b4c5d6e7-1234-4abc-9def-0123456789ab
Content-Type: application/json

{ "isCompleted": true }
```

Answer: 200 with the updated subtask.

Errors: 400 `Invalid subtask ID`, 400 `Validation failed`, 404 `Subtask not found`.

### DELETE /api/subtasks/:id

```http
DELETE /api/subtasks/b4c5d6e7-1234-4abc-9def-0123456789ab
```

```json
{
  "success": true,
  "message": "Subtask deleted",
  "data": { "id": "b4c5d6e7-1234-4abc-9def-0123456789ab" }
}
```

Errors: 400 `Invalid subtask ID`, 404 `Subtask not found`.

## Categories

Files: [categoryRoutes.js](../backend/src/routes/categoryRoutes.js),
[categoryController.js](../backend/src/controllers/categoryController.js),
[categories.test.js](../backend/tests/routes/categories.test.js).

| Field | Type | Create | Rules |
| --- | --- | --- | --- |
| `name` | string | Required | 1 to 50 characters after trimming. The API checks for duplicates ignoring case. |
| `color` | string | Optional | Six-digit hex color, stored in uppercase. Default `#6366F1`. |

Concurrent requests with different letter casing can both pass the application check.
The database index only prevents exact duplicates.

### GET /api/categories

Lists all categories, sorted by name.

```http
GET /api/categories
```

```json
{
  "success": true,
  "count": 1,
  "data": [
    {
      "id": "7a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
      "name": "Health",
      "color": "#0E9F9A",
      "taskCount": 3,
      "createdAt": "2026-12-26T06:00:00.000Z",
      "updatedAt": "2026-12-26T06:00:00.000Z"
    }
  ]
}
```

### POST /api/categories

```http
POST /api/categories
Content-Type: application/json

{ "name": "Health", "color": "#0e9f9a" }
```

Answer: 201 with the category in the form shown above and `"taskCount": 0`.

Errors: 400 `Validation failed`, 409 `A category with this name already exists`. If two identical names are
saved at the same moment, the second request gets 409 `A record with this value already exists`.

### PATCH /api/categories/:id

```http
PATCH /api/categories/7a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d
Content-Type: application/json

{ "color": "#1C7ED6" }
```

Answer: 200 with the updated category.

Errors: 400 `Invalid category ID`, 400 `Validation failed`, 404 `Category not found`, 409 for a duplicate name.

### DELETE /api/categories/:id

Deletes the category. Its tasks stay and lose their category.

```http
DELETE /api/categories/7a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d
```

```json
{
  "success": true,
  "message": "Category deleted. Its tasks are now uncategorized.",
  "data": {
    "id": "7a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    "uncategorizedTaskCount": 3
  }
}
```

Errors: 400 `Invalid category ID`, 404 `Category not found`.

## Dashboard

Files: [dashboardRoutes.js](../backend/src/routes/dashboardRoutes.js),
[dashboardController.js](../backend/src/controllers/dashboardController.js),
[dashboard.test.js](../backend/tests/routes/dashboard.test.js).

### GET /api/dashboard/stats

Takes no parameters. Counts tasks for the whole database.

```http
GET /api/dashboard/stats
```

```json
{
  "success": true,
  "data": {
    "totalTasks": 12,
    "completedTasks": 5,
    "pendingTasks": 6,
    "inProgressTasks": 1,
    "overdueTasks": 2,
    "todayTasks": 3,
    "completionPercentage": 42
  }
}
```

`todayTasks` includes completed tasks that are due today. `completionPercentage` is rounded, and is 0 without
tasks. The six counts run at the same time.

## Health

Files: [app.js](../backend/src/app.js),
[healthController.js](../backend/src/controllers/healthController.js),
[app.test.js](../backend/tests/routes/app.test.js).

### GET /api/health

Takes no parameters. Runs the smallest possible query (`SELECT 1`) to prove that the database answers.

```http
GET /api/health
```

Healthy, 200:

```json
{
  "success": true,
  "status": "ok",
  "database": "connected",
  "timestamp": "2026-12-26T06:00:00.000Z"
}
```

Database not reachable, 503:

```json
{
  "success": false,
  "status": "error",
  "database": "disconnected",
  "timestamp": "2026-12-26T06:00:00.000Z"
}
```

It does not check whether the tables exist.

## Rate limiting

The Express application contains **no rate limiter**, so a local backend never answers 429.

The Vercel API rule is configured to return HTTP 429 above the per-IP limit. See the
[deployment settings](DEPLOYMENT.md#firewall-and-rate-limiting) for the configured threshold.

The frontend is already prepared for a 429 answer. See
[HTTP 429 recovery](ARCHITECTURE.md#http-429-recovery).

## Application errors and platform errors

| | Application | Vercel platform or firewall |
| --- | --- | --- |
| Created by | Express controllers and `errorHandler.js` | Vercel, before Express runs |
| Format | JSON with `success`. Most errors include `message`. The health check has its own format. | Not guaranteed. It can be JSON, HTML or text. |
| Examples | 400, 401, 403, 404, 409, 413, 415, 500, 503 | Login page, 429, 403, platform timeouts |
| Visible in the backend log | Unexpected errors are | No, look in the Vercel dashboard |

A client must therefore not assume that every error contains JSON.
[api.js](../frontend/src/api/api.js) handles this: it ignores the body of a 429 answer, shows only messages that have
the format of the application, and undoes an edit only when the application itself refused it.

## Differences between the API and the UI

The frontend loads all tasks once and then filters, groups and sorts them in the browser. Some words therefore
have a slightly different meaning:

| Topic | API | UI |
| --- | --- | --- |
| "Today" | Every task due today, also completed or late ones | Only open tasks due later today. Late ones are in Overdue. |
| "Upcoming" | From tomorrow, with any status | From the day after tomorrow, only open tasks |
| Search | Title and description | Also the category name and subtasks |
| Equal priority | Newest first | Earliest due time first |

Keep this in mind if filtering ever moves to the server.
