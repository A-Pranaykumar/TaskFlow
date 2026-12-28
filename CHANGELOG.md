# Changelog

This file lists the important changes to TaskFlow. Its structure follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

- Updated the release documentation and replaced a developer-facing connection error with retry guidance.

### Fixed

- Signing out in an old tab no longer ends the session of another account that signed in later in another tab.
- An edit keeps its title, description and other fields when its category was deleted on another device.
- Open task details show newer text and dates from another device after loading again, so the next letter no longer overwrites them.
- Closing the tab or signing out now also warns while subtasks, categories and new or deleted tasks are still being sent.
- After a broken connection or a server error, messages no longer claim that a change was not saved. The list is loaded again, and adding the
  same task again needs a confirmation, so no accidental copies appear.
- Signing in works when the login page was open for more than an hour or in several tabs. After signing in in one tab, the others continue.
- Removing a suggested or chosen day in a new task no longer turns off the recognition of typed dates.

### Changed

- An edit without an answer from the server now shows "Not confirmed" instead of "Not saved", because it may have been saved.
- Without a network, changes are no longer sent at all, so the app can say for sure that nothing was saved. They are kept for Retry as before.

## [1.0.0] - 2026-12-26

PR #2 merged `develop` into `main` at `33b0a48`. Vercel deployed [TaskFlow](https://taskflow-omega-tan.vercel.app).
The release name follows the pull request title. Package versions are maintained separately.

### Added

- Sign-in with a personal Google account (`@gmail.com`), a login page, an account menu and sessions that last 30 days.
- Private task lists: every task and category belongs to one user, and subtasks belong to the owner of their task. The migration
  `20261226140000_add_users_and_ownership` preserved existing rows and ran on both the preview and production databases.
- Task management: add, edit, complete, reopen and delete tasks, with due dates, priorities, categories and subtasks.
- Express API and PostgreSQL database with the first Prisma migration, `20261224153155_init_task_schema`.
- Automated frontend and backend tests with Vitest and V8 coverage.
- A GitHub Actions workflow that runs lint, tests and the frontend build, without secrets or a real database.
- ESLint for the backend, and Prettier for the whole project.
- The frontend keeps pending task edits in memory after HTTP 429 and offers Retry after a wait.
- Vercel Services configuration for the frontend and the backend on one address.
- Project documentation: README, contributing guide, security policy, changelog, and documents about features, architecture, API, database, testing
  and deployment.

### Changed

- All API routes except the health check and the login now need a session.
- Category names are unique per user instead of for everyone.
- When a session ends, the login page covers the app. Unsaved edits are kept and saved after signing in again with the same account.
- Redesigned the interface with the Ocean theme, responsive layouts and a new icon.
- Fixed the local Node.js version at 24.24.0. The package files require Node.js 24.
- Marked the original deployment plan as a historical document that points to the current deployment guide.

### Deprecated

- Nothing.

### Removed

- 13 unused components and old frontend files.
- The unused `nodemon` package.

### Fixed

- Category names that contain `%` or `_` are no longer mistaken for duplicates of other names.
- Two simultaneous requests can no longer create the categories "Work" and "work".
- The backend lint check passes again.
- Improved validation, the reliability of autosave, error recovery and accessibility, with regression tests.
- Erasing a task name letter by letter no longer saves a half-erased name.
- Edits are only undone when the backend really refused them. They are kept after 401, 403, 408 and unreadable answers.
- Deleting a category no longer makes other waiting edits of its tasks fail.
- Date recognition leaves expressions such as "today's" and "5pm to 6pm" in the task name.
- The API only accepts due dates from 2000 to 2099, like the website. An old record outside this range no longer crashes the page.
- After several failed ticks, a subtask shows the state that was really saved.
- Deleting a subtask or category that is already gone is no longer an error.
- The status and the completion time of a task are always saved together.
- A new task that could not be added stays on the page until it is added or discarded, and the browser warns before leaving.

### Security

- Strengthened the API and prepared it better for production use.
- Replaced vulnerable versions of indirect dependencies.
- Added security headers for the deployed website.
- Protection against forged requests from other websites (CSRF).
- The Content Security Policy now allows Google's sign-in script, and nothing else from other websites.

### Known open points

- Investigate the reported mobile connection error if it recurs.
- Verify recovery from the configured HTTP 429 action on a controlled preview.
- Rehearse a database restore on an isolated branch.

## Milestones by commit

The descriptions follow the commit messages, and the dates are in India time. These are commits, not releases.

| Date | Commit | Milestone |
| --- | --- | --- |
| 24 December 2026 | `ef4ea21` | Repository created |
| 25 December 2026 | `a927321` | Frontend and backend with PostgreSQL migrations |
| 25 December 2026 | `60fe0e4` | Responsive redesign with the Ocean theme |
| 25 December 2026 | `cdb19fa` | Node.js version fixed at 24.24.0 |
| 26 December 2026 | `2543216` | First 527 automated tests |
| 26 December 2026 | `b7edf1d` | 13 unused components and old files removed |
| 26 December 2026 | `d2f0ac2` | Validation, autosave, error recovery and accessibility improved |
| 26 December 2026 | `69beca0` | Vulnerable indirect dependencies patched, `nodemon` removed |
| 26 December 2026 | `ef93b04` | API security strengthened, HTTP 429 handled |
| 26 December 2026 | `8ae39d1` | Vercel Services, Node.js runtime and security headers configured |
| 26 December 2026 | `732726f` | Google sign-in, sessions and user ownership |
| 26 December 2026 | `19429b5` | PR #1 merged the feature into develop |
| 26 December 2026 | `33b0a48` | PR #2 merged develop into main for production |

### Verified state at `8ae39d1`

Checked manually by the project owner on 26 December 2026:

- 666 tests passed: 268 in the backend and 398 in the frontend.
- The frontend lint, the frontend build and the Prisma Client generation passed.
- `npm audit` reported no known vulnerabilities in either project.
- A protected preview was deployed. Creating and completing a task was verified in its database.

## How to maintain this file

1. Add each important change under Unreleased, in the matching section.
2. Describe the effect for users or developers, not every edited file.
3. When there is a real release, move the entries to a new section with its version and date.
4. Never invent a version, date or tag.
