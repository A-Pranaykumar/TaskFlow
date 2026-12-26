# Security policy

This document describes how TaskFlow protects data today, which protections are missing, and how to report a problem.

> **Most important limitation:** TaskFlow has **no login and no task ownership**. Anyone who can reach the API can read, change and delete
> every task. Deployments must stay behind Vercel Authentication until this changes.

## Contents

- [Reporting a vulnerability](#reporting-a-vulnerability)
- [Supported versions](#supported-versions)
- [Protection at a glance](#protection-at-a-glance)
- [Secrets and environment variables](#secrets-and-environment-variables)
- [Input and queries](#input-and-queries)
- [Errors and timeouts](#errors-and-timeouts)
- [Security headers](#security-headers)
- [CORS](#cors)
- [Access to deployments](#access-to-deployments)
- [Rate limiting](#rate-limiting)
- [Database isolation](#database-isolation)
- [Dependencies](#dependencies)
- [Known security limitations](#known-security-limitations)
- [Planned: authentication and authorization](#planned-authentication-and-authorization)

## Reporting a vulnerability

No private reporting channel is documented for this project yet.

- **Do not** publish details of a vulnerability in a public issue, pull request or discussion.
- If the repository page on GitHub offers **Report a vulnerability** in its Security tab, use it. This document does not confirm that it is
  enabled.
- Otherwise, ask the repository owner for a private way to contact them, without giving details.

A useful report contains the affected commit, the steps to reproduce the problem and its possible effect. Use invented data. Do not include real
passwords, tokens or tasks of other people, and do not test against a deployment without permission.

There is no guaranteed response time and no reward program.

## Supported versions

There is no formal release. Only the latest state of the active development branch is maintained. Older commits receive no security fixes.

## Protection at a glance

| Protection | State | Where |
| --- | --- | --- |
| Input validation | Implemented | Controllers and `validators.js` |
| Request body limit | Implemented, 100 KB | `app.js` |
| Security headers | Implemented | Helmet and `vercel.json` |
| CORS allowlist | Implemented | `settings.js`, `app.js` |
| General error messages | Implemented | `errorHandler.js` |
| Time limits | Implemented | `settings.js`, `api.js` |
| Vercel Authentication | Enabled for All Deployments | Vercel dashboard |
| Rate limiting | **Observes only** | Vercel firewall |
| Login | **Missing** | |
| Task ownership | **Missing** | |

## Secrets and environment variables

The only secret that the application needs is `DATABASE_URL`, because it contains the database password.

- Real values belong in `backend/.env` for local work, and in the Vercel dashboard for deployments.
- [.gitignore](.gitignore) excludes `.env` files. Only the `.env.example` files with placeholders are stored.
- [settings.js](backend/src/config/settings.js) names a wrong variable, but never shows its value.
- Use a different database address for each environment.

**If a secret was published**, change it at the provider immediately. Deleting it from the newest commit is not enough, because it stays in the
Git history and may have been copied.

### Why secrets must never be in `VITE_*` variables

Vite copies the value of every `VITE_*` variable that the code uses into the JavaScript files of the website. Every visitor downloads these
files and can read them. For example, a variable named `VITE_DATABASE_PASSWORD` would publish the password. Saving it as a "secret" in Vercel does
not help, because it becomes public during the build.

The browser should only receive things that everyone may know. Secrets stay in the backend.

## Input and queries

- **Allowlist:** unknown fields and query parameters are rejected. A client cannot set fields such as `completedAt`.
- **Limits:** titles have at most 200 characters, descriptions 5,000, category names 50 and searches 200.
- **Formats:** IDs, colors, dates, statuses and priorities are checked.
- **Body limit:** a body over 100 KB is refused with 413 before a controller runs.
- **SQL injection:** all application queries use Prisma's model functions, which send values separately from the SQL. The only raw query is the
  constant `SELECT 1` of the health check, which contains no user input.
- **Script injection:** React shows task text as text, not as HTML. The source code does not use `dangerouslySetInnerHTML`.

Checks in the browser help the user, but are not a protection. Anyone can send a request without the website, so the API checks everything again.

## Errors and timeouts

[errorHandler.js](backend/src/middleware/errorHandler.js) sends only a general message for unexpected errors. Details, which may contain host names,
are written to the server log. Access to the logs should therefore be limited too.

| Time limit | Value | Set in |
| --- | --- | --- |
| Connecting to the database | 10 seconds | `settings.js` |
| Waiting for one query | 10 seconds | `settings.js` |
| Waiting for the API in the browser | 15 seconds | `api.js` |
| Stopping the local server | 10 seconds | `startServer.js` |

The limits stop the *waiting*. The database may still finish a query after its limit.

## Security headers

**Website**, set in [vercel.json](vercel.json):

| Header | Effect |
| --- | --- |
| `Content-Security-Policy` | Scripts, fonts and connections only from the own address. Styles may also be inline. No embedding in other sites. |
| `X-Content-Type-Options: nosniff` | The browser does not guess file types |
| `X-Frame-Options: DENY` | Protects against clickjacking in older browsers |
| `Referrer-Policy: no-referrer` | Other sites do not learn which page a visitor came from |
| `Permissions-Policy` | No camera, microphone or location |

`style-src` contains `'unsafe-inline'`. This is weaker than a policy without it, but does not allow scripts. The repository does not record why it is
needed. Test the whole UI in a preview before removing it.

**API**, set by Helmet in [app.js](backend/src/app.js): a policy that allows nothing to load, plus Helmet's standard headers, such as
`Strict-Transport-Security`. The `X-Powered-By` header is removed.

Tests check the configuration. That the headers arrive on every page of the real preview is not recorded as verified.

## CORS

CORS (Cross-Origin Resource Sharing) decides whether a script on **another website** may read an answer of this API in a browser.

| Situation | Allowed websites |
| --- | --- |
| Local development | `http://localhost:5173`, or the addresses in `CLIENT_URL` |
| Preview and production without `CLIENT_URL` | Only the same-origin frontend can read responses through the browser by default. |

**CORS is not access control.**

- Only browsers respect it. Tools such as `curl` and other servers ignore it.
- It does not know who the user is.
- It controls reading the answer. Some simple requests can still reach the server.

## Access to deployments

Vercel Authentication and an application login solve different problems:

| | Vercel Authentication (exists) | Application login (missing) |
| --- | --- | --- |
| Question | May this person open the deployment? | Which TaskFlow user is this? |
| Managed by | Vercel | TaskFlow |
| Known to the backend code | No | Would be |
| Separates the tasks of different people | **No** | Yes, together with ownership checks |

Two people who pass the Vercel login see and change the same tasks. The protection also depends on a dashboard setting. If someone changes it, the
API becomes public. Bypass links and automation secrets skip it and must be treated like passwords.

## Rate limiting

A firewall rule in Vercel counts requests to `/api/`: 100 per 60 seconds per IP address.

| | Monitoring (now) | Enforcement (pending) |
| --- | --- | --- |
| Firewall action | Log | Too Many Requests (429) |
| Requests over the configured limit | Recorded and **allowed** | Refused |
| Protects against overload | No | Partly |

Counting by IP address has limits. Several people can share one address, and an attacker can use many. The local backend has no rate limit.

## Database isolation

- Neon has separate branches for development, preview and production.
- The preview branch was created as schema-only, without copied tasks.
- The browser never receives a database address.
- The current tests use a mock Prisma client and a dummy database URL. See [TESTING.md](docs/TESTING.md#test-isolation-and-safety).
- The rights of the database user were not checked. Before production, the application should use a user that has only the rights it needs.

## Dependencies

- Lock files fix the exact versions, and `npm ci` installs exactly these.
- At commit `8ae39d1`, `npm audit` reported no known vulnerabilities in either project.
- [backend/package.json](backend/package.json) uses `overrides` to force certain versions of indirect dependencies. Commit `69beca0`
  pins `effect` under `@prisma/config` to 3.22.1 and `mysql2` under `prisma` to 3.25.0. Recheck the need for these
  overrides on Prisma upgrades and rerun validation, generation, tests and both audits.

Run `npm audit` again regularly, because new problems become known over time. It only finds **known** problems in packages, not mistakes in our own
code. Do not run `npm audit fix --force` without reviewing the changes. No automatic dependency check is configured in the repository.

## Known security limitations

| Limitation | Consequence |
| --- | --- |
| No login | The API cannot identify anyone |
| No task owner | Everyone with access can change everything |
| Firewall only observes | Too many requests are not stopped |
| No record of changes | It is not possible to see who changed what |
| No pagination | One request returns all tasks |
| No automatic security checks | Problems must be found by hand |
| No tested restore | It is unclear how quickly data could be recovered |
| No independent security review | No certification or guarantee exists |

## Planned: authentication and authorization

**Not implemented.** Two different questions must be answered:

- **Authentication: who are you?** For example, by signing in with a password or another provider.
- **Authorization: what may you do?** For example, you may only open your own tasks.

A login alone is not enough. If Asha signs in and requests the ID of Ravi's task, the server must refuse it. Every query must therefore include the
owner. Hiding the task in the frontend is not a protection.

Before public access, the project needs at least:

- [ ] a well-known login solution instead of self-made password storage,
- [ ] ownership checks for tasks, subtasks, categories and dashboard counts,
- [ ] tests that try to access another user's data,
- [ ] secure sessions, and protection against forged requests if cookies are used,
- [ ] rate limiting for login attempts, and
- [ ] a decision about the existing tasks without an owner.

See [future database considerations](docs/DATABASE.md#future-login-and-task-ownership).
