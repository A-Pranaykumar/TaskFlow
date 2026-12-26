# TaskFlow deployment plan

> **Historical document.** This is the original plan, written before the first deployment. For current instructions, use
> [DEPLOYMENT.md](DEPLOYMENT.md). Since this plan was written:
>
> - A protected preview was deployed, and its database connection was verified.
> - Signed-out visitors must log in to Vercel for `/`, `/api/health` and `/api/tasks`.
> - The Express entrypoint `src/app.js` works in the preview.
> - The firewall rule is active in Log mode. Blocking with 429 is still pending.
> - The preview database has tables but had an empty migration history. **Don't run the `prisma migrate deploy` command from Part 3
>   there** before reading
>   [the database risks](DATABASE.md#risk-existing-tables-with-an-empty-migration-history).
>
> The text below is unchanged.

The configuration files are ready. **Nothing has been deployed or tested on Vercel yet.**
Facts about Vercel and Neon come from their documentation, read on 26 December 2026.
The sources are at the end.

## Overview

TaskFlow uses **one Vercel project** with two services on the same address:

| Address | Service | Folder | Build |
| --- | --- | --- | --- |
| `/api/...` | `backend` (Express) | `backend/` | `npm run build` creates the Prisma Client |
| Everything else | `frontend` (Vite) | `frontend/` | `npm run build` creates the website in `dist` |

Vercel's feature for this is called **Services**. It is still in **beta**.

## Part 1: Already in the code

| What | Where |
| --- | --- |
| Services, routes, build commands | `vercel.json` |
| Security headers of the website | `vercel.json`, inside the `frontend` service |
| Security headers of the API | Helmet, in `backend/src/app.js` |
| Node 24 | `engines` in both `package.json` files. Vercel chooses the exact 24.x version. |
| Checks of the environment variables | `backend/src/config/settings.js` |
| Examples of the variables | `backend/.env.example` and `frontend/.env.example` |

How it works:

- **Routes:** Vercel uses the first rule that matches, so `/api` must stay above the general rule.
  The backend receives the full address, including `/api`.
- **Backend:** Vercel imports the Express app from `src/app.js`. That file never starts a server.
  `src/server.js` does, but only for `npm run dev` and `npm start`.
- **Frontend:** the published website calls `/api` on its own address, so it needs no CORS permission.
- **Scripts:** the website may only run its own script files. Code written directly inside `index.html`
  is blocked. That is why the theme script is in `frontend/public/theme-init.js`.
- **Vercel Toolbar:** these headers may also block Vercel's comment toolbar on previews.
  TaskFlow itself does not need it.

## Part 2: Settings in the Vercel dashboard

### Project

1. Import the repository. Keep **Root Directory** at the top folder, where `vercel.json` is.
2. If Vercel asks for a **Framework Preset**, choose **Services**.
3. Don't enter build commands in the dashboard. They are in `vercel.json`.
4. Set the **Function Region** closest to your Neon database.

Importing a project can start a production deployment immediately. Without `DATABASE_URL`, the API
can't work or reach your data. Still, check the protection below before you add that variable.

### Protection

Open Settings > Deployment Protection > Vercel Authentication:

| Option | Previews | Production domain |
| --- | --- | --- |
| Standard Protection (default) | Protected | **Public** |
| All Deployments | Protected | Protected |

**Choose All Deployments until TaskFlow has a login.** Both options are available on every plan.

Vercel does not say explicitly that API routes are covered. Check it in a private browser window:
open `/` and `/api/tasks` on a preview and on production. Both must ask for a Vercel login.
Don't share bypass links or the automation secret, because they skip this protection.

### Environment variables

Open Settings > Environment Variables. Redeploy after every change.

| Variable | Needed? | Value |
| --- | --- | --- |
| `DATABASE_URL` (Production) | Yes | Neon's **pooled** address (`-pooler` in the name). Save it as a secret. |
| `DATABASE_URL` (Preview) | Yes | The address of a **different** Neon branch, never the production one. |
| `CLIENT_URL` | No | Leave it out. |
| `VITE_API_URL` | No | Leave it out. The security headers would block another address. |
| `PORT` | No | Leave it out. |

Turn on **Enable access to System Environment Variables**. The backend uses `VERCEL_ENV` to apply
the strict production rules to previews too.

If `DATABASE_URL` is missing or wrong, the API stops with a clear message in the Vercel log.

### Rate limiting

This is set up in Vercel's firewall, not in our code. A counter in memory would not work, because
Vercel can run several copies of the backend at once.

1. Open the project's **Firewall**, then **Configure** and **New Rule**.
2. Name it `API limit`. If: **Request Path** starts with `/api/`.
3. Then: **Rate Limit**, **Fixed Window**, 60 seconds, 100 requests, key **IP**.
4. Start with the action **Log**. Use the app normally for a few days and check the results.
5. Change the action to **Too Many Requests (429)**, then review and publish.

100 is a starting value, not a measured one. The Hobby plan allows one rate-limit rule per project.
Vercel counts per region, so the limit is not exact.

The frontend handles 429 answers: it keeps the user's input, waits, and offers a manual retry.
**Use only the 429 action.** Deny and Challenge send other answers. The frontend then keeps the
edit as well, but it can't tell the user how long to wait.

## Part 3: Database

- **Preview branch:** create a separate Neon branch for previews. A branch starts as a copy of its
  parent, so it can contain your real tasks. Keep previews protected.
- **Migrations are never automatic.** No build or install script runs them. Neon's guide shows a
  build command that does, so don't copy it.
- To update a database, run `npx prisma migrate deploy` in `backend/` yourself, using Neon's
  **direct** address (without `-pooler`). Do this before publishing code that needs the change.

## Part 4: First deployment

1. Do the dashboard steps above, with the protection first.
2. Deploy a preview from a branch.
3. In the build log, check that the backend ran `prisma generate` and that Node 24 was used.
4. In a private window, check that `/` and `/api/tasks` ask for a Vercel login.
5. Log in and check:
   - `/api/health` answers `"database": "connected"`.
   - You can add, edit and delete a test task.
   - Light and dark mode work, and the fonts look right.
   - The browser console shows no "Content Security Policy" errors from TaskFlow's own files.
6. Add the firewall rule in Log mode.
7. Publish to production with **All Deployments** still on, and repeat steps 4 and 5.

Not confirmed by the documentation, so check these first if the preview fails:

- The format of the Express `entrypoint` (`src/app.js`). Vercel's Services examples use Python.
- That headers inside the `frontend` service reach every page and file.

## What still blocks a public launch

1. **No login.** Anyone who can open the app can read, change and delete every task.
2. **No owner for tasks.** All visitors share one list. This needs a login and a database change.
3. **No page limit for `GET /api/tasks`.** It always returns all tasks.
4. **Not tested on Vercel.** See Part 4.
5. **Database backups.** Check how far back your Neon plan can restore data.

Later improvement: Vercel recommends `attachDatabasePool` from `@vercel/functions`, which closes unused
database connections. It needs a new dependency, so it is not included.

## Sources

- [Services](https://vercel.com/docs/services), [settings](https://vercel.com/docs/services/config-reference) and [routing](https://vercel.com/docs/services/routing)
- [vercel.json](https://vercel.com/docs/project-configuration/vercel-json)
- [Express on Vercel](https://vercel.com/docs/frameworks/backend/express)
- [Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
- [Environment variables](https://vercel.com/docs/environment-variables) and [system variables](https://vercel.com/docs/environment-variables/system-environment-variables)
- [Deployment Protection](https://vercel.com/docs/deployment-protection)
- [Rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
- [Prisma on Vercel](https://www.prisma.io/docs/orm/prisma-client/deployment/serverless/deploy-to-vercel)
- [Neon with Prisma](https://neon.com/docs/guides/prisma) and [Neon with Vercel](https://neon.com/docs/guides/vercel-managed-integration)
