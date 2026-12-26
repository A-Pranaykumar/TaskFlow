# Security policy

This document describes how TaskFlow protects data today, which protections are missing, and how to report a problem.

> **Current state:** the Google login and private task lists are implemented and tested with fake data, but **not deployed yet**. Keep
> deployments behind Vercel Authentication until the [open points](#known-security-limitations) are solved.

## Contents

- [Reporting a vulnerability](#reporting-a-vulnerability)
- [Supported versions](#supported-versions)
- [Protection at a glance](#protection-at-a-glance)
- [Login and sessions](#login-and-sessions)
- [Private tasks](#private-tasks)
- [Forged requests](#forged-requests)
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
| Login and sessions | Implemented, not deployed yet | `authController.js`, `sessions.js` |
| Task ownership | Implemented, not deployed yet | `requireUser.js` and every controller |
| Protection against forged requests | Implemented, not deployed yet | `csrfProtection.js`, `cookies.js` |

## Login and sessions

- **Google checks the password.** TaskFlow never sees or stores one, and asks Google for no permission beyond name and email.
- **The backend checks Google's ID token** with the official `google-auth-library`: signature, client ID, issuer and expiry time. It also
  compares the nonce, a random value that proves that this browser started this login.
- **Only personal accounts:** the address must be verified and end with exactly `@gmail.com`. Company accounts are refused.
- **Users are recognized by Google's permanent ID** (`sub`), not by their email address.
- **Sessions:** the browser gets a random token in a cookie. The database stores only its SHA-256 hash, so a copy of the table does not
  let anyone sign in. A session ends after 30 days or when signing out.
- **The cookie** is `HttpOnly` (JavaScript can't read it), `SameSite=Strict`, and in deployments `Secure` with the `__Host-` prefix.
  Nothing about the login is stored in `localStorage` or `sessionStorage`.
- **Tokens are never logged**, not even when the check fails.

## Private tasks

A login alone is not enough. If Asha signs in and requests the ID of Ravi's task, the server must refuse it.

- [app.js](backend/src/app.js) puts [requireUser.js](backend/src/middleware/requireUser.js) in front of all routes except the health check and the
  login. A new route below that line is protected automatically.
- Every query of the controllers contains the ID of the signed-in user, which comes only from the session. Subtasks are checked through their task.
- A record of another user gives the same 404 answer as a missing one, so nobody learns that it exists.
- [ownership.test.js](backend/tests/routes/ownership.test.js) tries to reach another user's data through every route.
- In the browser, another account always starts with a new, empty app. Edits of the previous user are neither shown nor sent.

## Forged requests

In a CSRF attack, another website makes the browser of a signed-in user send a request to TaskFlow. Two protections work together:

1. `SameSite=Strict`: the browser does not send the cookie with requests that another website starts.
2. Every changing request needs the header `X-TaskFlow-Request`. Another website cannot add it without permission through [CORS](#cors).

## Secrets and environment variables

The only secret that the application needs is `DATABASE_URL`, because it contains the database password. The Google client ID is not a secret.
The Google client secret is not used, so do not store it anywhere in this project.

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
| `Content-Security-Policy` | Scripts, fonts and connections only from the own address and [Google's sign-in](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid#content_security_policy) (`accounts.google.com/gsi/`). Styles may also be inline. No embedding in other sites. |
| `X-Content-Type-Options: nosniff` | The browser does not guess file types |
| `X-Frame-Options: DENY` | Protects against clickjacking in older browsers |
| `Referrer-Policy: strict-origin-when-cross-origin` | Other sites learn only the address of the website, not the page. Google's sign-in needs it. |
| `Cross-Origin-Opener-Policy: same-origin-allow-popups` | Separates the page from other sites, but lets Google's popup answer |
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
- It does not know who the user is. That is the task of the [session](#login-and-sessions).
- It controls reading the answer. Some simple requests can still reach the server.

## Access to deployments

Vercel Authentication and an application login solve different problems:

| | Vercel Authentication | Application login |
| --- | --- | --- |
| Question | May this person open the deployment? | Which TaskFlow user is this? |
| Managed by | Vercel | TaskFlow |
| Known to the backend code | No | Yes |
| Separates the tasks of different people | **No** | Yes, together with ownership checks |

During development a visitor passes both, one after the other. Vercel's protection depends on a dashboard setting. Bypass links and automation secrets skip it and must be treated like passwords.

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
| Login not checked in a real deployment | Cookies, headers and Google's popup are only tested with fakes |
| Firewall only observes | Too many requests are not stopped, including login attempts |
| No list of active sessions | A user cannot sign out a lost device. Its session ends after 30 days at the latest. |
| Users cannot delete their account | It must be done by hand in the database |
| No record of changes | It is not possible to see who changed what |
| No pagination | One request returns all tasks |
| No automatic security checks | Problems must be found by hand |
| No tested restore | It is unclear how quickly data could be recovered |
| No independent security review | No certification or guarantee exists |
| Old records without an owner | Nobody sees them until they are [assigned by hand](docs/DATABASE.md#existing-records-without-an-owner) |
