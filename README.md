# TaskFlow

TaskFlow is a personal task manager that runs in the browser. You write a task such as "Call mum tomorrow 5pm", and TaskFlow recognises
the date, puts the task in the right group and saves your changes automatically.

It is a full-stack JavaScript project with a React frontend, an Express API and a PostgreSQL database. It is also a software engineering
learning project, so its [design decisions](docs/ARCHITECTURE.md#engineering-decisions-and-trade-offs) are documented.

> **Status:** in development. A protected preview is deployed. There is no public release. The Google login and private task
> lists are implemented, but **not deployed or tested with a real database yet**. See [Status](#status).

## Why TaskFlow

A simple list does not show what matters now, and a large project tool needs too much attention for personal tasks. TaskFlow aims to:

- make adding a task as quick as typing one sentence,
- show clearly what is overdue, due today and coming later,
- keep edits safe when the connection is slow or breaks, and
- stay small enough to be understood completely.

The repository contains no written requirements. These goals are a summary of what the implementation does.

## Features

- Add, edit, complete, reopen and delete tasks, with undo for adding, completing and reopening
- Date recognition for "today", "tomorrow" and times
- Automatic groups: Overdue, Today, Tomorrow, Upcoming, No date and Completed
- Priorities, colored categories and subtasks
- Search and sorting
- Autosave with clear "Saving", "Saved" and "Not saved" messages, and a manual retry
- Light, dark and system theme
- Layouts for desktop and phone, keyboard shortcuts and accessible controls

[FEATURES.md](docs/FEATURES.md) describes each feature with its rules and limits.

## Technology

Package versions come from the lockfiles. The project specifies Node.js separately.

| Part | Technology | Version |
| --- | --- | --- |
| Frontend | React | 19.3.1 |
| | Vite | 8.4.6 |
| | Motion, Lucide icons, date-fns | 15.0.3, 1.96.0, 4.4.0 |
| Backend | Node.js | 24.x, locally 24.24.0 |
| | Express | 5.3.0 |
| | Helmet, cors | 9.0.0, 2.8.6 |
| Database | PostgreSQL, hosted by Neon | Not fixed in the repository |
| | Prisma ORM | 7.10.1 |
| Tests | Vitest | 5.1.2 |
| | React Testing Library, Supertest | 16.3.3, 7.3.2 |
| Hosting | Vercel Services | Preview only |

## Architecture

```mermaid
flowchart LR
    User(["User"]) --> React["React app in the browser"]
    React -- "JSON over /api" --> Express["Express API"]
    Express --> Prisma["Prisma Client"]
    Prisma --> DB[("PostgreSQL on Neon")]
```

**In simple English:** the user works with the React app. It sends requests to the Express API, which checks them and uses Prisma to read and
write the database. Answers return the same way. The browser never talks to the database directly.

[ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the details.

## Project structure

```text
TaskFlow/
  backend/
    prisma/         Database schema and migrations
    src/            Express app: routes, controllers, middleware, config, utils
    tests/          Backend tests
  frontend/
    public/         Icon, fonts and the theme script
    src/            React app: components, hooks, api, utils
    tests/          Frontend tests
  docs/             Detailed documentation
  vercel.json       Deployment configuration
```

## Local setup

### You need

- **Node.js 24.** The project uses 24.24.0, as written in [.nvmrc](.nvmrc).
- **npm**, which comes with Node.js.
- **Git.**
- **A PostgreSQL database for development**, for example a separate Neon branch.

### 1. Get the code

The protected preview was tested at `8ae39d1` on `feature/ui-redesign`. At that point the deployment from
`main` still used the initial commit. For a fresh checkout of the redesign, run the following commands.

```bash
git clone --branch feature/ui-redesign https://github.com/A-Pranaykumar/TaskFlow.git
cd TaskFlow
git branch --show-current
node --version
```

If you already have a checkout, check the current branch before starting. Use your version manager to select
Node.js 24 for this project if needed. Check the version in both terminals before installing packages.

### 2. Set up the backend

```bash
cd backend
npm ci
```

If `backend/.env` is missing, copy `backend/.env.example` to it. Set `DATABASE_URL` to your development database, and
`GOOGLE_CLIENT_ID` to the client ID of a Google OAuth client of the type "Web application". In the Google Cloud Console, this client needs the
authorized JavaScript origins `http://localhost` and `http://localhost:5173`.
For a new, empty Neon database, start with its direct connection string for the migration in step 3.
The placeholders below illustrate the format.

```text
DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require"
GOOGLE_CLIENT_ID="YOUR-CLIENT-ID.apps.googleusercontent.com"
```

Never commit this file. Then create the Prisma Client:

```bash
npm run build
```

### 3. Create the tables

**Only for a new, empty development database**, run the following in `backend/`. Confirm the direct address
(without `-pooler`) points to the empty database. Check for a conflicting `DATABASE_URL` in your terminal
before running the migration. Keep credentials private.

```bash
npx prisma migrate deploy
```

Does the database already contain tables? Then read [the migration risks](docs/DATABASE.md#risk-existing-tables-with-an-empty-migration-history)
first.

### 4. Start the backend

For Neon, set `DATABASE_URL` in `backend/.env` to the pooled address of the **same development branch**.
From `backend/`, run the following command.

```bash
npm run dev
```

Open `http://localhost:5000/api/health`. It should show `"database":"connected"`.

### 5. Start the frontend

Copy `frontend/.env.example` to `frontend/.env` and set `VITE_GOOGLE_CLIENT_ID` to the same client ID as in the backend. Then, in a second
terminal, start at the repository root.

```bash
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173` and sign in with a personal Google account that ends with `@gmail.com`. Use `localhost`, not `127.0.0.1`,
because Google only accepts the addresses you entered.

### Environment variables

| Variable | Where | Required | Default for local work |
| --- | --- | --- | --- |
| `DATABASE_URL` | Backend | Yes | None |
| `GOOGLE_CLIENT_ID` | Backend | Yes | None |
| `VITE_GOOGLE_CLIENT_ID` | Frontend | Yes, for signing in | None |
| `CLIENT_URL` | Backend | No | `http://localhost:5173` |
| `PORT` | Backend | No | `5000` |
| `VITE_API_URL` | Frontend | No | `http://localhost:5000/api` |

Everything that starts with `VITE_` becomes public. Never use it for a secret.

## Scripts

| Command | `backend/` | `frontend/` |
| --- | --- | --- |
| `npm run dev` | API with automatic restart | Development server |
| `npm run build` | Create the Prisma Client | Create the website in `dist/` |
| `npm start` | API without automatic restart | Not available |
| `npm run preview` | Not available | Show the built website locally |
| `npm run lint` | Check the code with ESLint | Check the code with ESLint |
| `npm run format` | Format the code with Prettier | Format the code with Prettier |
| `npm run format:check` | Only report unformatted files | Only report unformatted files |
| `npm test` | Run all tests | Run all tests |
| `npm run test:watch` | Tests in watch mode | Tests in watch mode |
| `npm run test:coverage` | Tests with coverage | Tests with coverage |

There are no scripts in the top folder.

## Tests

Measured manually by the project owner at commit `8ae39d1` on 26 December 2026:

| | Tests | Files | Statements | Branches |
| --- | --- | --- | --- | --- |
| Backend | 268 | 13 | 100% | 100% |
| Frontend | 398 | 25 | 97.49% | 94.34% |

All 666 tests passed. They use a fake database and fake network answers, so they do not prove that the deployed system works. See
[TESTING.md](docs/TESTING.md).

## Status

| Area | State |
| --- | --- |
| Features listed above | Implemented |
| Protected Vercel preview with its own database branch | Deployed and checked |
| Firewall rate limit | Observes only (Log). Blocking with 429 is pending. |
| Google login and private task lists | Implemented and tested with fakes. Not deployed yet. |
| Production release | Not done |

There is no public demo.

## Documentation

| Document | Read it to learn |
| --- | --- |
| [Features](docs/FEATURES.md) | What the app does, with rules and limits |
| [Architecture](docs/ARCHITECTURE.md) | How it works and which trade-offs were made |
| [API](docs/API.md) | Every endpoint with examples |
| [Database](docs/DATABASE.md) | Tables, relationships and migration risks |
| [Testing](docs/TESTING.md) | How tests work and what they do not prove |
| [Deployment](docs/DEPLOYMENT.md) | How it runs on Vercel and what is missing for production |
| [Security](SECURITY.md) | Protections, limits and how to report a problem |
| [Contributing](CONTRIBUTING.md) | How to make a change |
| [Changelog](CHANGELOG.md) | What has changed |
| [Original deployment plan](docs/deployment-plan.md) | Historical plan with its sources |

New here? Read Features, then Architecture, then Database.

## Known limitations

- Only personal `@gmail.com` accounts can sign in. Users cannot delete their account themselves.
- All times are India time.
- All tasks are loaded at once.
- Changes from another tab or device appear only after a reload.
- The app does not work offline.
- No automated test uses a real database or a real browser.

## Future improvements

**Needed before a public release:** the database migration and a check of the login in a preview, firewall blocking with 429, and a tested backup and migration process.

**Useful later:** browser tests, pagination and a time zone per user.

## License

The repository has no license file for its own code. The fonts have their own
[license](frontend/public/fonts/LICENSE.txt).
