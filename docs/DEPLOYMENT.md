# Deploying TaskFlow

This document describes the current deployment setup. It replaces the instructions in
[deployment-plan.md](deployment-plan.md), which is kept as the original plan with its sources.

> [TaskFlow](https://taskflow-omega-tan.vercel.app) went live on 26 December 2026 from `main` at `33b0a48`.
> The [checklist](#production-readiness-checklist) separates completed checks from follow-up work.

## Contents

- [Deployment architecture](#deployment-architecture)
- [Verified state](#verified-state)
- [Preview and production](#preview-and-production)
- [Project configuration](#project-configuration)
- [Request rewrites](#request-rewrites)
- [Security headers](#security-headers)
- [Environment variables](#environment-variables)
- [Neon and database branches](#neon-and-database-branches)
- [Deployment protection](#deployment-protection)
- [Firewall and rate limiting](#firewall-and-rate-limiting)
- [Preview deployment workflow](#preview-deployment-workflow)
- [Post-deployment verification](#post-deployment-verification)
- [Troubleshooting](#troubleshooting)
- [Rollback](#rollback)
- [Production readiness checklist](#production-readiness-checklist)

## Deployment architecture

```mermaid
flowchart TD
    Browser["Browser"] --> Protect["Vercel firewall and deployment access settings"]
    Protect --> Route{"Path starts with /api/ ?"}

    subgraph Vercel["One Vercel project"]
        Route -- "Yes" --> Backend["backend service: Express, src/app.js"]
        Route -- "No" --> Frontend["frontend service: built Vite files"]
    end

    Backend -- "Preview" --> Preview[("Neon preview / taskflow_auth_preview")]
    Backend -- "Production" --> Prod[("Neon production / neondb")]
    Dev[("Neon development branch")]
    Local["Local backend"] --> Dev
```

**In simple English:** the browser uses one address for everything. Vercel first checks access and then sends `/api/` requests to Express
and all others to the built website. The preview deployment uses the preview database branch. Local work is intended to use the
development branch. The local `.env` file was not inspected for this document.
Each deployment selects one database through its own `DATABASE_URL`.

Vercel Authentication and the firewall are two separate Vercel features. They share one box because this document does not describe the
order in which Vercel applies them.

## Verified state

Release records and manual checks show the following:

| Point | Result |
| --- | --- |
| Frontend and backend run in one Vercel project | Verified |
| Protected preview deployment | Verified |
| Preview reaches its database | Verified |
| Creating and completing a task is stored in Neon | Verified |
| Production sign-in | Google sign-in and task loading worked in manual checks |
| Signed-out access | The public site loads. The tasks API asks the visitor to sign in. |
| Firewall | API rate limit enabled with the HTTP 429 action |
| Migrations | Prisma reported both preview and production up to date |
| Production | Vercel marked `33b0a48` Ready and Current |

Not recorded as verified:

- whether the security headers reach every page and file of the preview
- which Node.js 24 version Vercel used
- editing and deleting tasks, themes and fonts in the preview
- whether a reported mobile sign-in interruption can be reproduced
- the frontend's behavior with a real 429 answer from the firewall

## Preview and production

| | Preview | Production |
| --- | --- | --- |
| Purpose | Test a change before release | The version for real use |
| Usually created by | A push to a branch that is not the production branch | A push to the production branch, or promoting a deployment |
| Database | Neon preview branch | Neon production branch |
| `VERCEL_ENV` | `preview` | `production` |
| Checks in `settings.js` | Strict | Strict |
| State in TaskFlow | Login and task loading checked on `develop` | Live on `main` |

**Take care with the production branch.** On Vercel, a push to the configured production branch normally starts a production deployment. Check
which branch is configured before you merge or push. This setting is in the Vercel dashboard and cannot be seen in the repository.

### GitHub integration

PR #1 merged `feature/ui-redesign` into `develop` at `19429b5`. PR #2 merged `develop` into `main` at `33b0a48`.
After an environment variable change, redeploy the affected branch and check the deployment ID as well as the commit.
A successful build alone cannot confirm that sign-in or database access works.

A GitHub Actions workflow, [ci.yml](../.github/workflows/ci.yml), runs lint, tests and the frontend build. It never deploys and is not
connected to Vercel, so check its result before deploying.

## Project configuration

[vercel.json](../vercel.json) contains the setup. Build commands should not be entered again in the dashboard.

| Service | Folder | Framework | Build command | Result |
| --- | --- | --- | --- | --- |
| `frontend` | `frontend/` | Vite | `npm run build`, which runs `vite build` | Static files in `dist` |
| `backend` | `backend/` | Express | `npm run build`, which runs `prisma generate` | The app exported by `src/app.js` |

- The **Root Directory** in Vercel must be the top folder, where `vercel.json` is.
- Verify that the deployment builds both services defined in `vercel.json`. The original import screen showed **Other** on the initial commit.
- **Function Region:** choose the one closest to the Neon database, because every API request needs the database.

**Backend entrypoint.** Vercel imports [app.js](../backend/src/app.js), which exports the Express app and never opens a port.
[server.js](../backend/src/server.js) is only for `npm run dev` and `npm start`.

**Prisma Client generation.** The generated client is not in Git, so each build creates it. This does not touch the database. **No build
script runs a migration.**

**Node.js version.** Both package manifests request Node.js 24.x. The local project version in
[.nvmrc](../.nvmrc) is 24.24.0. Check the build log for the exact version Vercel used.

[deployment.test.js](../backend/tests/deployment.test.js) checks the most important parts of this configuration without deploying.

## Request rewrites

This excerpt shows only the routing rules. Keep the service definitions and security headers in the full file.

```json
{
  "rewrites": [
    { "source": "/api/(.*)", "destination": { "service": "backend" } },
    { "source": "/(.*)", "destination": { "service": "frontend" } }
  ]
}
```

The first matching rule is used, so the `/api` rule must stay on top. If the order were reversed, API requests would receive website
files. The backend receives the full path, including `/api`.

Because both services share one address, the browser sees a **same-origin** request. No CORS permission is needed.

## Security headers

Headers come from two places:

| Answer | Set in | Main rules |
| --- | --- | --- |
| Website | `vercel.json` | Own scripts and connections only, plus Google's sign-in, no embedding in other sites, no camera, microphone or location |
| API | Helmet in `app.js` | Load nothing, no embedding in other sites |

Practical consequences for the website:

- Script code written directly in `index.html` is blocked. That is why the theme script is a separate file.
- The website may only contact its own address and Google's sign-in (`https://accounts.google.com/gsi/`). A `VITE_API_URL` on another address would be blocked.
- The Vercel comment toolbar may be blocked on previews. TaskFlow does not need it.

The local Vite dev server does not apply the website headers from `vercel.json`. Express still sends Helmet
headers locally. Inspect the actual website and API responses in the preview.

[SECURITY.md](../SECURITY.md#security-headers) explains each header.

## Environment variables

Enter values in the Vercel dashboard under Settings > Environment Variables. Redeploy after a change. **Never** write a real value in the
repository, an issue or a screenshot.

| Variable | Used by | Required | On Vercel |
| --- | --- | --- | --- |
| `DATABASE_URL` | Backend | Yes | Pooled Neon address, saved as a secret, different for Preview and Production |
| `GOOGLE_CLIENT_ID` | Backend | Yes | The client ID of the Google OAuth client. The API does not start without it. |
| `VITE_GOOGLE_CLIENT_ID` | Frontend | Yes | The same value. Vite copies it into the website during the build, so redeploy after a change. |
| `CLIENT_URL` | Backend | No | Leave it out. Only needed if another website calls the API. |
| `PORT` | Backend | No | Leave it out. Only used by the local server, default 5000. |
| `VITE_API_URL` | Frontend | No | Leave it out. It is public and would conflict with the security headers. |
| `VERCEL_ENV` | Backend | Recommended | Set by Vercel. Turn on "Enable access to System Environment Variables". |

`settings.js` uses `VERCEL_ENV` to apply strict rules to previews: the database must not be on localhost, and `CLIENT_URL` must use HTTPS. If a
value is wrong, the API stops and names the variable in the log, without showing the value.

Local examples are in [backend/.env.example](../backend/.env.example) and
[frontend/.env.example](../frontend/.env.example).

### Google login

In the Google Cloud Console, open the OAuth client and add the address of each deployment under **Authorized JavaScript origins**, for example
`https://YOUR-PROJECT.vercel.app`. Google accepts no wildcards. Vercel creates a new address for every deployment, so use the **branch
address** of the preview, which stays the same. The popup sign-in needs no redirect URI and no client secret.

While the consent screen is in **Testing**, only the listed test users can sign in.

## Neon and database branches

| Neon branch | Vercel environment | Address to use |
| --- | --- | --- |
| Development | None, intended for local work | In the local `backend/.env` |
| Preview | Preview | Pooled |
| Production | Production | Pooled |

The preview branch started as a schema-only branch. The release uses the separate database `taskflow_auth_preview` on that
branch and `neondb` on the production branch. Both received the two migrations. For Git branch `develop`, check the
branch-specific Preview secret. Vercel Development is a different scope.

A preview sign-in once returned Prisma P2021 because the connected database lacked the User table. Verify both the branch
and database name before migrating. See [the schema-only case](DATABASE.md#risk-existing-tables-with-an-empty-migration-history).

### Safe migration planning

For every future change to the tables:

1. Create and review the migration on the development branch.
2. Prefer changes that also work with the old code, such as adding an optional column.
3. Check the state and history of the target database.
4. Create a restore point.
5. Practise on a separate Neon branch.
6. Run the migration by hand, with the **direct** address, before publishing code that needs it.
7. Test the app, and only then remove old columns in a later change.

## Deployment protection

The public production domain opens the TaskFlow sign-in screen. The application checks sessions on private routes.
Verify preview protection separately in Vercel. Never share protection bypass links or automation secrets.

## Firewall and rate limiting

| Setting | Current value |
| --- | --- |
| Paths | Starting with `/api/` |
| Limit | 100 requests per 60 seconds |
| Counted per | IP address |
| Action | Too Many Requests (429) |

The dashboard showed the published 429 action. The automated tests simulate this response.
Verify recovery in a controlled preview before claiming end-to-end coverage. Avoid generating bursts against production.

**Use only the 429 action.** Deny and Challenge send other answers. The frontend keeps the user's edit then too, but it
can't tell the user how long to wait.

According to the original plan, Vercel counts per region, so the limit is not exact. Several people behind one IP address share it.

There is no limiter in Express. A counter in memory would not be reliable, because Vercel can run several copies of the backend.

## Preview deployment workflow

1. Run the backend build to generate Prisma Client. Run both test suites, then the frontend lint and build.
2. Check that no secret is part of the change.
3. Compare the migration history of the intended database with the release. Plan any pending changes separately.
4. Check that the Preview `DATABASE_URL` secret covers the intended Git branch and points to the preview database.
   In Vercel, create a **Preview** deployment for the branch or use its automatic build. Confirm the commit ID.
5. Read the build log. The backend must run `prisma generate`, and Node.js 24 must be used.
6. Do the [verification](#post-deployment-verification) below.
7. Write down what was tested and at which commit.

## Post-deployment verification

**Access**

- [ ] Check preview access against the project settings. On the production domain, the TaskFlow login screen should load.

**Application checks**

- [ ] Before TaskFlow sign-in, check that `/api/health` reports a connection and `/api/tasks` returns 401.
- [ ] Signing in with a personal Gmail account works, and a reload keeps the session.
- [ ] The cookie `__Host-taskflow_session` is marked HttpOnly, Secure and SameSite=Strict in the developer tools.
- [ ] A company account is refused with a clear message.
- [ ] A second Gmail account sees none of the first account's tasks and categories.
- [ ] Signing out shows the login page, also after a reload.
- [ ] A test task can be added, edited, completed, reopened and deleted.
- [ ] The change is in the **expected** Neon branch, and in no other.
- [ ] Light and dark mode work, and the fonts look right.
- [ ] The browser console shows no Content Security Policy errors for TaskFlow's own files.
- [ ] The answers for `/` and `/api/health` contain the expected security headers.
- [ ] The backend log contains no unexpected errors.

`/api/health` runs `SELECT 1`. It proves that the database answers, but not that the tables exist. Always test a real task as well.

## Troubleshooting

| Problem | Likely cause | What to do |
| --- | --- | --- |
| "Please check the environment variables" in the log | A variable is missing or wrong | Correct the named variable and redeploy |
| Health check returns 503 | Wrong address, or the database is not reachable | Check the variable for this environment and the Neon status |
| "The given origin is not allowed" in the console, or an empty button | The address is missing in the Google client | Add the exact address under Authorized JavaScript origins. Changes can take some minutes. |
| "VITE_GOOGLE_CLIENT_ID is missing" on the login page | The variable was not set during the build | Set it and redeploy |
| Google's window closes, then "could not confirm this sign-in" | Different client IDs in frontend and backend | Use the same value for both variables |
| Health check works, sign-in returns 500 | Check the server log for Prisma P2021 | Confirm the database target, tables and migration history before changing anything |
| Health check works, tasks return 500 | The tables may be missing or different | Read the log and compare the schema. Do not reset the database. |
| `/api` paths show the website | Rewrite order is wrong | Compare with [Request rewrites](#request-rewrites) |
| The generated Prisma files are not found | `prisma generate` did not run | Check the backend build log |
| Blocked script or connection in the console | The Content Security Policy | Use a separate script file and the same address |
| "Can't reach the server" on the website | Network problem, or an expired Vercel login | Copy unsaved text first. Restore the connection or sign in in another tab, then retry. Reloading clears drafts. |
| The first request is slow | The database or function was asleep | Try again. Connecting may take up to 10 seconds. |
| Tasks of another environment appear | Wrong database branch | Stop testing and check `DATABASE_URL` for this environment |

## Rollback

| What went wrong | What to do |
| --- | --- |
| New code has a bug | Use a previously verified deployment compatible with the current schema, or revert the change and redeploy. The initial scaffold cannot serve TaskFlow. |
| Wrong environment variable | Correct it and redeploy |
| A migration caused a problem | Prefer a new corrective migration. Restoring the database is the last option, because newer changes are lost. |

**Returning to old code does not return the database to an old state.** This is why migrations should also work with the previous version of
the code.

No rollback or database restore has been practised yet.

## Production readiness checklist

**First release and follow-up**

- [x] Login in the application, and ownership checks in every query (tested with fakes)
- [x] Verified separate task lists with two personal Gmail accounts in preview
- [x] Applied the [ownership migration](DATABASE.md#preparing-a-database-for-the-login) to preview and production
- [x] Changed the firewall action to HTTP 429
- [x] Checked the production migration history
- [x] Checked Google login and task loading on the production domain
- [ ] Verify recovery from a real 429 on an isolated preview
- [ ] Recheck account isolation on the production domain with disposable tasks
- [ ] Practise a restore on a separate database branch

**Strongly recommended**

- [x] Run automated tests on pull requests
- [ ] Tests with a real, separate database
- [ ] Alerts for errors and failed health checks
- [ ] Pagination for `GET /api/tasks`
- [ ] Add a repeatable mobile and screen reader test to the release checklist
- [ ] Closing of unused database connections on Vercel. The original plan mentions `attachDatabasePool` from `@vercel/functions`, which needs a
      new dependency.

## Related documents

- [Security policy](../SECURITY.md)
- [Database](DATABASE.md)
- [Testing](TESTING.md)
- [Original deployment plan, with links to the Vercel and Neon documentation](deployment-plan.md)
