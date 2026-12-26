# Deploying TaskFlow

This document describes the current deployment setup. It replaces the instructions in
[deployment-plan.md](deployment-plan.md), which is kept as the original plan with its sources.

> **Status on 26 December 2026:** a protected **preview** deployment works. The application has **not** been released to production, and it
> is not ready for the public. See the [production readiness checklist](#production-readiness-checklist).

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
    Browser["Browser"] --> Protect["Vercel platform: Authentication and firewall, rate rule in Log mode"]
    Protect --> Route{"Path starts with /api/ ?"}

    subgraph Vercel["One Vercel project"]
        Route -- "Yes" --> Backend["backend service: Express, src/app.js"]
        Route -- "No" --> Frontend["frontend service: built Vite files"]
    end

    Backend -- "DATABASE_URL" --> Preview[("Neon preview branch")]
    Prod[("Neon production branch")]
    Dev[("Neon development branch")]
    Local["Local backend"] --> Dev
```

**In simple English:** the browser uses one address for everything. Vercel first checks access and then sends `/api/` requests to Express
and all others to the built website. The preview deployment uses the preview database branch. Local work is intended to use the
development branch. The local `.env` file was not inspected for this document.
The production branch exists, but no released application uses it yet, so it has no arrow.

Vercel Authentication and the firewall are two separate Vercel features. They share one box because this document does not describe the
order in which Vercel applies them.

## Verified state

The project owner checked these points manually:

| Point | Result |
| --- | --- |
| Frontend and backend run in one Vercel project | Verified |
| Protected preview deployment | Verified |
| Preview reaches its database | Verified |
| Creating and completing a task is stored in Neon | Verified |
| Vercel Authentication for All Deployments | Enabled |
| Signed-out access to `/`, `/api/health` and `/api/tasks` | Requires a Vercel login |
| Firewall rate-limit rule | Active, action **Log** |
| Blocking with HTTP 429 | **Pending** |
| Production release | **Not done** |

Not recorded as verified:

- whether the security headers reach every page and file of the preview
- which Node.js 24 version Vercel used
- editing and deleting tasks, themes and fonts in the preview
- the Google login, which was added later and is **not deployed yet**
- the frontend's behavior with a real 429 answer from the firewall

## Preview and production

| | Preview | Production |
| --- | --- | --- |
| Purpose | Test a change before release | The version for real use |
| Usually created by | A push to a branch that is not the production branch | A push to the production branch, or promoting a deployment |
| Database | Neon preview branch | Neon production branch |
| `VERCEL_ENV` | `preview` | `production` |
| Checks in `settings.js` | Strict | Strict |
| State in TaskFlow | Works, protected | Not released |

**Take care with the production branch.** On Vercel, a push to the configured production branch normally starts a production deployment. Check
which branch is configured before you merge or push. This setting is in the Vercel dashboard and cannot be seen in the repository.

### GitHub integration

The dashboard showed the GitHub repository connected. The protected preview used `feature/ui-redesign`
at `8ae39d1`. The Production entry showed `main` at `ef4ea21`, the initial commit. Its root page returned
404. A deployment marked **Ready** can still lack the app.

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

The preview branch was created as **schema-only**. It contains the tables but no copied tasks, and its migration history was empty when
inspected.

> **Do not run a migration on the preview branch without preparation.** Read
> [Risk: existing tables with an empty migration history](DATABASE.md#risk-existing-tables-with-an-empty-migration-history) first. The
> general instruction in the original plan to run `prisma migrate deploy` does not fit this branch.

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

Vercel Authentication asks visitors for a Vercel login before they reach the deployment. It is enabled for **All Deployments**.

| Option | Previews | Production domain |
| --- | --- | --- |
| Standard Protection | Protected | **Public** |
| All Deployments (current) | Protected | Protected |

Keep All Deployments. The login of TaskFlow does not replace it before the [checklist](#production-readiness-checklist) is finished. Do not share bypass links or automation secrets, because they skip this protection.

This is **not** the login of the application. After Vercel's login, every person also signs in to TaskFlow with Google and sees only their own
tasks.

## Firewall and rate limiting

| Setting | Current value |
| --- | --- |
| Paths | Starting with `/api/` |
| Limit | 100 requests per 60 seconds |
| Counted per | IP address |
| Action | **Log** |

**Log only observes.** A request over the limit still reaches the backend. This helps to find a suitable limit without blocking real users.

To enforce the limit later:

1. Use the app normally for several days and look at the firewall log.
2. Check how close normal use comes to 100 requests. This number is a starting value, not a measured one.
3. Change the action to **Too Many Requests (429)** and publish the rule.
4. Test the [recovery in the frontend](ARCHITECTURE.md#http-429-recovery) in a preview.

**Use only the 429 action.** Deny and Challenge send other answers. The frontend keeps the user's edit then too, but it
can't tell the user how long to wait.

According to the original plan, Vercel counts per region, so the limit is not exact. Several people behind one IP address share it.

There is no limiter in Express. A counter in memory would not be reliable, because Vercel can run several copies of the backend.

## Preview deployment workflow

1. Run the backend build to generate Prisma Client. Run both test suites, then the frontend lint and build.
2. Check that no secret is part of the change.
3. Check whether the change needs a migration. The Google login does: follow
   [Preparing a database for the login](DATABASE.md#preparing-a-database-for-the-login) before deploying it.
4. Check that the Preview `DATABASE_URL` secret covers the intended Git branch and points to the preview database.
   In Vercel, create a **Preview** deployment for the branch or use its automatic build. Confirm the commit ID.
5. Read the build log. The backend must run `prisma generate`, and Node.js 24 must be used.
6. Do the [verification](#post-deployment-verification) below.
7. Write down what was tested and at which commit.

## Post-deployment verification

**Access**

- [ ] In a private window, `/`, `/api/health` and `/api/tasks` all ask for a Vercel login.

**After signing in**

- [ ] `/api/health` answers with `"database": "connected"`, and `/api/tasks` returns 401.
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
| Health check works, signing in returns 500 | The ownership migration has not been run | See [Preparing a database](DATABASE.md#preparing-a-database-for-the-login) |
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

**Must be finished before a public release**

- [x] Login in the application, and ownership checks in every query (tested with fakes)
- [ ] The same checked in a real preview with two Google accounts
- [ ] The [ownership migration](DATABASE.md#preparing-a-database-for-the-login) practised and run
- [ ] Existing tasks without an owner [assigned](DATABASE.md#existing-records-without-an-owner)
- [ ] Firewall action changed from Log to 429, and tested
- [ ] Migration history checked on the production branch
- [ ] Backup and restore checked and practised
- [ ] Verification in a real preview for the exact commit to be released

**Strongly recommended**

- [ ] Tests that run automatically before merging
- [ ] Tests with a real, separate database
- [ ] Alerts for errors and failed health checks
- [ ] Pagination for `GET /api/tasks`
- [ ] Tests on real phones and with a screen reader
- [ ] Closing of unused database connections on Vercel. The original plan mentions `attachDatabasePool` from `@vercel/functions`, which needs a
      new dependency.

## Related documents

- [Security policy](../SECURITY.md)
- [Database](DATABASE.md)
- [Testing](TESTING.md)
- [Original deployment plan, with links to the Vercel and Neon documentation](deployment-plan.md)
