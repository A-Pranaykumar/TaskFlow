# Contributing to TaskFlow

This guide explains how to make a change safely.

> **Rules and recommendations.** The repository enforces very little automatically. Unless this guide says "checked by a tool", a rule is a
> **recommended practice** that contributors follow and reviewers check.

## Contents

- [What is enforced today](#what-is-enforced-today)
- [Setup](#setup)
- [Where things belong](#where-things-belong)
- [Branches and workflow](#branches-and-workflow)
- [Commit messages](#commit-messages)
- [Coding conventions](#coding-conventions)
- [Changing the API](#changing-the-api)
- [Changing the database](#changing-the-database)
- [Tests](#tests)
- [Security](#security)
- [Documentation](#documentation)
- [Pull request checklist](#pull-request-checklist)
- [Code review](#code-review)

## What is enforced today

| Topic | State |
| --- | --- |
| ESLint in the frontend | Configured. You start it yourself with `npm run lint`. |
| ESLint in the backend | Configured. You start it yourself with `npm run lint`. |
| Prettier | Configured. `npm run format:check` still reports older files, so GitHub does not check it. |
| GitHub Actions | [ci.yml](.github/workflows/ci.yml) runs lint, tests and the frontend build for pull requests and for pushes to `main`. |
| Git hooks | None in the repository |
| Minimum test coverage | **Not configured** |
| Branch protection on GitHub | Unknown. It cannot be seen in the repository. |

GitHub does not check the formatting or the test coverage. Unless branch protection is switched on, a failed run does not block merging.

## Setup

Follow [Local setup](README.md#local-setup) in the README. You need Node.js 24.24.0 and your own development database. Never develop with the
preview or production database.

Use `npm ci` to install exactly the versions in the lock file. Use `npm install <package>` only when you really want to add or update a package, and
commit the changed lock file as well.

## Where things belong

| You want to change | Look in |
| --- | --- |
| The page as a whole | `frontend/src/App.jsx` |
| One part of the UI | `frontend/src/components/` |
| Loading and saving | `frontend/src/hooks/useTaskData.js` |
| Requests to the server | `frontend/src/api/api.js` |
| Dates, groups, sorting | `frontend/src/utils/` |
| Colors and spacing | `frontend/src/index.css` |
| An endpoint | `backend/src/routes/` and `backend/src/controllers/` |
| Shared checks | `backend/src/utils/validators.js` |
| Tables | `backend/prisma/schema.prisma` |

[ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how these parts work together.

## Branches and workflow

Existing branches:

| Branch | Recommended use |
| --- | --- |
| `main` | Stable state |
| `develop` | Finished features that are tested together |
| `feature/ui-redesign` | Current feature work |

The repository does not define these uses formally. Before you push to a branch, check which one Vercel uses for production. A push there can start a
production deployment.

**Names for new branches:** a type and a short description, such as `feature/task-pagination`, `fix/subtask-rollback` or `docs/api-examples`.

**Working on the current preview.** The tested version is on `feature/ui-redesign` at `8ae39d1`.
For a change that depends on the redesign, check that your base branch contains the necessary code.
If `develop` still lacks it, base the change on `feature/ui-redesign` and target that branch for review.

**Recommended workflow once the redesign is in `develop`**

1. Update your local copy and create a branch from `develop`.
2. Make one small, complete change.
3. Add or update tests.
4. Run the [checks](#tests).
5. Update the documentation.
6. Look at your own changes line by line.
7. Open a pull request to `develop`.
8. Merge to `main` only after testing a preview.

## Commit messages

The existing history uses the Conventional Commits style:

```text
type: short description of the change
```

| Type | Use |
| --- | --- |
| `feat` | New behavior for users |
| `fix` | A corrected problem |
| `refactor` | Better structure, same behavior |
| `test` | Only tests |
| `docs` | Only documentation |
| `chore` | Tools, configuration or dependencies |

Good: `fix: keep the subtask state when two requests fail`. Not helpful: `update code`.

One commit should contain one idea, so that it can be understood and reverted alone.

## Coding conventions

These describe the existing code:

- JavaScript with ES modules (`import` and `export`), without TypeScript.
- Two spaces, semicolons and double quotes. Prettier takes care of this. Format the files you edit, for example with
  `npx prettier --write src/App.jsx`. `npm run format` changes the whole project, so commit that separately.
- Clear, complete names, such as `getTodayProgress`. Yes-or-no values start with `is`, `has` or `can`.
- Constants for special numbers, such as `TYPING_DELAY`.
- Comments explain **why** in simple English.
- `async` and `await` instead of long `.then()` chains.

**Components**

- One main component per file, named like the file.
- Styles go in a CSS file with the same name. Use the variables from `index.css` instead of fixed colors, so both themes work.
- Components never call `fetch()`. They use the functions in `api.js`, usually through `useTaskData`.
- Do not store a value that can be calculated from other state.
- Use real buttons and labels. Each icon button needs an `aria-label`.
- Look for an existing building block first: `Modal`, `Dropdown`, `Checkbox`, `Notice`, `EmptyState`.

**Changes to `useTaskData.js`** need special care. Read
[Saving edits with useTaskData](docs/ARCHITECTURE.md#saving-edits-with-usetaskdata) first. Test what happens with fast edits, failures and late
answers, not only the normal case.

## Changing the API

1. Add the route in `routes/` and the logic in `controllers/`.
2. Check the ID first, then the body, and only then use the database.
3. Accept only known fields, and return all validation errors at once.
4. Use the existing answer format with `success`, `data`, `message` and `errors`.
5. Never send internal error details to the client.
6. Test success, wrong input, a missing record and a database error.
7. Update `frontend/src/api/api.js` if the frontend needs it.
8. Update [API.md](docs/API.md).

Changing or removing a field can break the frontend. Add new things first and remove old ones later.

## Changing the database

Read [DATABASE.md](docs/DATABASE.md#migrations) before you start.

- Change `schema.prisma` and create a migration in your **development** database.
- Read the created SQL. Look for deleted columns or tables.
- Never edit a migration that has already been applied somewhere.
- Commit the schema and the migration together.
- Run `npm run build` in `backend/` to update the Prisma Client. Do not commit the generated files.
- Never add a migration to a build, install or start script.
- Do not use `prisma db push` or `prisma migrate reset` on a shared database.
- Explain in the pull request how the change works with existing data, and how to undo it.

## Tests

Run these before each pull request:

```bash
# in backend/
npm run lint
npm test

# in frontend/
npm run lint
npm test
npm run build
```

- New behavior needs a test. A corrected bug needs a test that fails without the correction.
- Tests must not use a real database or a real network. Use the existing helpers.
- Test behavior that a user or API client can see, not internal details.
- Check the page by hand as well, on desktop and phone sizes.

There is no enforced coverage minimum. A clear drop should still be explained. See [TESTING.md](docs/TESTING.md).

## Security

- Never commit `.env` files, database addresses, passwords, tokens or bypass links.
- Never put a secret in a `VITE_*` variable, because it becomes public.
- Check screenshots and logs for private data before you share them.
- Check all input in the backend, even if the frontend already does.
- Before adding a package, ask whether it is needed, maintained and trustworthy. Then run `npm audit`.
- Report vulnerabilities as described in [SECURITY.md](SECURITY.md#reporting-a-vulnerability), not in a public issue.

## Documentation

| You change | Update |
| --- | --- |
| Something a user sees | [FEATURES.md](docs/FEATURES.md) |
| An endpoint | [API.md](docs/API.md) |
| The schema | [DATABASE.md](docs/DATABASE.md) |
| Structure or saving logic | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Hosting or environment variables | [DEPLOYMENT.md](docs/DEPLOYMENT.md) and the `.env.example` file |
| Protections or access | [SECURITY.md](SECURITY.md) |
| Setup, scripts or versions | [README.md](README.md) |
| Anything important | [CHANGELOG.md](CHANGELOG.md), under Unreleased |

Describe what exists. Mark plans clearly as plans, and name the commit and date of measured results.

## Pull request checklist

- [ ] The description explains what changed and why.
- [ ] The change has one purpose.
- [ ] Lint and tests pass in both projects, and the frontend build passes.
- [ ] New behavior and errors are tested.
- [ ] UI changes were checked in light and dark mode, on a small screen and with the keyboard.
- [ ] No secret, private data or generated file is included.
- [ ] Database changes are explained and include a migration.
- [ ] The documentation is up to date.
- [ ] Known limitations are named honestly.

## Code review

Reviewers look first for problems that harm users: lost data, wrong results, security and broken behavior. Style comes last.

Useful questions are:

- What happens if the request fails, is slow or arrives twice?
- Can wrong input reach the database?
- Would a new developer understand this code?
- Is there a simpler solution?

Comment on the code, not on the person, and explain the reason. Authors may disagree, and should explain why.

If you work alone, wait a little and then review your own pull request with the same questions.
