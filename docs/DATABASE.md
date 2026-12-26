# TaskFlow database

This document describes the PostgreSQL database behind TaskFlow: its tables, relationships, rules,
migrations and risks. The source of truth is
[schema.prisma](../backend/prisma/schema.prisma) and the [migrations](../backend/prisma/migrations).

> The migration `20261226140000_add_users_and_ownership` is **prepared but has not been run on any real database**. Until then, the
> real databases have only the tables and columns of the first migration, and the current code does not work with them.

## Contents

- [Overview](#overview)
- [Entity relationship diagram](#entity-relationship-diagram)
- [Data dictionary](#data-dictionary)
- [Enums](#enums)
- [Keys, constraints and indexes](#keys-constraints-and-indexes)
- [Relationships and deletion](#relationships-and-deletion)
- [Dates and time zones](#dates-and-time-zones)
- [Where data is validated](#where-data-is-validated)
- [Prisma concepts](#prisma-concepts)
- [Migrations](#migrations)
- [Preparing a database for the login](#preparing-a-database-for-the-login)
- [Existing records without an owner](#existing-records-without-an-owner)
- [Risk: existing tables with an empty migration history](#risk-existing-tables-with-an-empty-migration-history)
- [Environments and Neon branches](#environments-and-neon-branches)
- [Pooled and direct connections](#pooled-and-direct-connections)
- [Backup and recovery](#backup-and-recovery)

## Overview

| Part | Responsibility |
| --- | --- |
| PostgreSQL | Stores the rows and enforces types, required columns, uniqueness and foreign keys |
| Neon | Hosts PostgreSQL in the cloud and provides separate database branches |
| Prisma ORM | Describes the tables in one schema file, generates the client code and manages migrations |
| `pg` with `@prisma/adapter-pg` | The driver that opens the actual connections |
| [config/prisma.js](../backend/src/config/prisma.js) | Creates the one shared Prisma Client that all controllers import |

There are five tables: `User`, `Session`, `Task`, `Category` and `Subtask`. Every task and category belongs to
one user. A subtask has no owner column, because it belongs to the owner of its task.

## Entity relationship diagram

```mermaid
erDiagram
    User ||--o{ Session : "signs in with"
    User |o--o{ Task : "owns"
    User |o--o{ Category : "owns"
    Category |o--o{ Task : "groups"
    Task ||--o{ Subtask : "contains"

    User {
        uuid id PK
        varchar googleSub UK "Google's ID of the account"
        varchar email
        varchar name
        timestamptz createdAt
        timestamptz updatedAt
    }
    Session {
        uuid id PK
        char tokenHash UK "SHA-256, never the token"
        timestamptz createdAt
        timestamptz expiresAt
        uuid userId FK
    }
    Category {
        uuid id PK
        varchar name "max 50"
        varchar nameKey "name in lower case"
        uuid userId FK "nullable, unique with nameKey"
        varchar color "default #6366F1"
        timestamptz createdAt
        timestamptz updatedAt
    }
    Task {
        uuid id PK
        varchar title "max 200"
        text description "nullable"
        TaskStatus status "default PENDING"
        TaskPriority priority "default MEDIUM"
        boolean isStarred "default false"
        timestamptz dueDate "nullable"
        timestamptz completedAt "nullable"
        timestamptz createdAt
        timestamptz updatedAt
        uuid categoryId FK "nullable"
        uuid userId FK "nullable"
    }
    Subtask {
        uuid id PK
        varchar title "max 200"
        boolean isCompleted "default false"
        timestamptz createdAt
        uuid taskId FK
    }
```

**In simple English:** a user owns tasks and categories, and can be signed in on several devices. A category can group many tasks, or none. A task belongs to one category at
most, and may have no category. A task can contain many subtasks, and every subtask belongs to
exactly one task.

## Data dictionary

"Set by" shows who fills in the value when the API creates a row.

### User

One person who has signed in.

| Field | PostgreSQL type | Required | Default | Set by | Meaning |
| --- | --- | --- | --- | --- | --- |
| `id` | `UUID` | Yes | Random UUID | Prisma Client | Primary key |
| `googleSub` | `VARCHAR(255)` | Yes | None | Google's token | Google's permanent ID of the account. An email address could change. |
| `email` | `VARCHAR(320)` | Yes | None | Google's token | Shown in the account menu, updated at every login |
| `name` | `VARCHAR(200)` | Yes | None | Google's token | Shown in the account menu, updated at every login |
| `createdAt` | `TIMESTAMPTZ(3)` | Yes | Current time | Default | First login |
| `updatedAt` | `TIMESTAMPTZ(3)` | Yes | None in SQL | Prisma Client | Time of the last change |

### Session

One browser in which a user is signed in.

| Field | PostgreSQL type | Required | Default | Set by | Meaning |
| --- | --- | --- | --- | --- | --- |
| `id` | `UUID` | Yes | Random UUID | Prisma Client | Primary key |
| `tokenHash` | `CHAR(64)` | Yes | None | Controller | SHA-256 hash of the token in the cookie. The token itself is not stored. |
| `createdAt` | `TIMESTAMPTZ(3)` | Yes | Current time | Default | Time of the login |
| `expiresAt` | `TIMESTAMPTZ(3)` | Yes | None | Controller | 30 days after the login |
| `userId` | `UUID` | Yes | None | Controller | Foreign key to `User.id` |

Expired sessions are refused immediately. Their rows are deleted the next time anybody signs in.

### Task

One to-do item.

| Field | PostgreSQL type | Required | Default | Set by | Meaning |
| --- | --- | --- | --- | --- | --- |
| `id` | `UUID` | Yes | Random UUID | Prisma Client | Primary key |
| `title` | `VARCHAR(200)` | Yes | None | Client | Name of the task |
| `description` | `TEXT` | No | `NULL` | Client | Longer note. The API allows 5,000 characters. |
| `status` | `TaskStatus` | Yes | `PENDING` | Client or default | Stage of the task |
| `priority` | `TaskPriority` | Yes | `MEDIUM` | Client or default | Importance |
| `isStarred` | `BOOLEAN` | Yes | `false` | Client or default | Star flag. The API supports it, but the current UI does not show it. |
| `dueDate` | `TIMESTAMPTZ(3)` | No | `NULL` | Client | Exact due moment |
| `completedAt` | `TIMESTAMPTZ(3)` | No | `NULL` | Controller | When the task was completed. Cleared when it is reopened. |
| `createdAt` | `TIMESTAMPTZ(3)` | Yes | Current time | Default | Creation time |
| `updatedAt` | `TIMESTAMPTZ(3)` | Yes | None in SQL | Prisma Client | Time of the last change |
| `categoryId` | `UUID` | No | `NULL` | Client | Foreign key to `Category.id` |
| `userId` | `UUID` | No | `NULL` | Session | The owner. Only [old records](#existing-records-without-an-owner) have none. |

"Overdue" is **not** a column. [taskDateHelpers.js](../backend/src/utils/taskDateHelpers.js)
calculates it when data is read. A stored flag would be wrong as soon as time passes.

### Category

A label such as "Work" that groups tasks.

| Field | PostgreSQL type | Required | Default | Set by | Meaning |
| --- | --- | --- | --- | --- | --- |
| `id` | `UUID` | Yes | Random UUID | Prisma Client | Primary key |
| `name` | `VARCHAR(50)` | Yes | None | Client | Name, as the user wrote it |
| `nameKey` | `VARCHAR(100)` | Yes | None | Controller | The name in lower case, only used to find duplicates |
| `userId` | `UUID` | No | `NULL` | Session | The owner. Only old records have none. |
| `color` | `VARCHAR(7)` | Yes | `#6366F1` | Client or default | Hex color, stored in uppercase by the API |
| `createdAt` | `TIMESTAMPTZ(3)` | Yes | Current time | Default | Creation time |
| `updatedAt` | `TIMESTAMPTZ(3)` | Yes | None in SQL | Prisma Client | Time of the last change |

### Subtask

One checklist step inside a task.

| Field | PostgreSQL type | Required | Default | Set by | Meaning |
| --- | --- | --- | --- | --- | --- |
| `id` | `UUID` | Yes | Random UUID | Prisma Client | Primary key |
| `title` | `VARCHAR(200)` | Yes | None | Client | Name of the step |
| `isCompleted` | `BOOLEAN` | Yes | `false` | Client or default | Whether the step is done |
| `createdAt` | `TIMESTAMPTZ(3)` | Yes | Current time | Default | Creation time, used for ordering |
| `taskId` | `UUID` | Yes | None | URL of the request | Foreign key to `Task.id` |

`Subtask` has no `updatedAt` field.

> **Inserting rows with plain SQL:** the migration contains no SQL default for `id` or `updatedAt`,
> because Prisma Client generates both. A hand-written `INSERT` must supply them.

## Enums

An enum is a column that accepts only a fixed list of values.

| Enum | Values, in declared order |
| --- | --- |
| `TaskStatus` | `PENDING`, `IN_PROGRESS`, `COMPLETED` |
| `TaskPriority` | `LOW`, `MEDIUM`, `HIGH`, `URGENT` |

The order matters. PostgreSQL sorts enums in the order they were declared, and
`GET /api/tasks?sortBy=priority` depends on that to return `URGENT` first.

## Keys, constraints and indexes

| Name in the migration | Type | Columns | Why it exists |
| --- | --- | --- | --- |
| `Task_pkey`, `Category_pkey` and so on | Primary key | `id` | Identifies each row |
| `User_googleSub_key` | Unique index | `User.googleSub` | One user per Google account |
| `Session_tokenHash_key` | Unique index | `Session.tokenHash` | Finds the session of a request |
| `Session_userId_idx`, `Session_expiresAt_idx` | Index | `Session.userId`, `Session.expiresAt` | Finds the sessions of a user, and expired ones |
| `Category_userId_nameKey_key` | Unique index | `Category.userId`, `Category.nameKey` | Each user has a name only once, ignoring case. Two users can both have "Work". |
| `Task_userId_createdAt_idx` | Index | `Task.userId`, `Task.createdAt` | Loads the tasks of one user |
| `Task_categoryId_idx` | Index | `Task.categoryId` | Finds the tasks of a category |
| `Task_status_dueDate_idx` | Index | `Task.status`, `Task.dueDate` | Supports filtering by status and due date |
| `Subtask_taskId_idx` | Index | `Subtask.taskId` | Loads the subtasks of a task |
| `Task_categoryId_fkey` | Foreign key | `Task.categoryId` to `Category.id` | `ON DELETE SET NULL`, `ON UPDATE CASCADE` |
| `Subtask_taskId_fkey` | Foreign key | `Subtask.taskId` to `Task.id` | `ON DELETE CASCADE`, `ON UPDATE CASCADE` |
| `Session_userId_fkey` | Foreign key | `Session.userId` to `User.id` | `ON DELETE CASCADE`, `ON UPDATE CASCADE` |
| `Task_userId_fkey`, `Category_userId_fkey` | Foreign key | `userId` to `User.id` | `ON DELETE RESTRICT`, `ON UPDATE CASCADE` |

An index is like the index of a book: it lets the database find rows without reading the whole table.
Text search on `title` and `description` has no special index, so it reads more rows as the table grows.

## Relationships and deletion

| Relationship | Cardinality | When the parent is deleted |
| --- | --- | --- |
| `Category` to `Task` | One to many, optional | The tasks stay and `categoryId` becomes `NULL` |
| `Task` to `Subtask` | One to many, required | The subtasks are deleted too |
| `User` to `Session` | One to many, required | The sessions are deleted too |
| `User` to `Task` and `Category` | One to many | Refused while the user still owns something, so tasks never disappear by accident |

**Example 1.** The category "Work" has three tasks. Deleting "Work" keeps all three, but they no longer
have a category. The API reports `"uncategorizedTaskCount": 3`.

**Example 2.** The task "Pack for the trip" has the subtasks "Passport" and "Charger". Deleting the task
deletes both subtasks, because a checklist step has no meaning without its task.

**Referential integrity** means that a reference always points to a row that exists. The controllers check
this first, to give a clear message. The foreign key is the final guard. For example, a category may
disappear between the check and the save. PostgreSQL then refuses the row, Prisma reports `P2003`, and
[errorHandler.js](../backend/src/middleware/errorHandler.js) returns a 400 answer.

Deletion is permanent. There is no "deleted" flag and no trash.

## Dates and time zones

- Every date column is `TIMESTAMPTZ(3)`: an exact moment, precise to one millisecond.
- The API requires a time zone in every `dueDate`, so the server never has to guess.
- The application treats every user as being in India (`Asia/Kolkata`, UTC+05:30).

| In India | Stored moment (UTC) |
| --- | --- |
| 26 December 2026, 17:00 | `2026-12-26T11:30:00.000Z` |
| 26 December 2026, no time chosen | `2026-12-26T18:29:00.000Z`, which is 23:59 in India |

The second row is a convention of the frontend, not of the database. There is no column that says "date
only", so [dateUtils.js](../frontend/src/utils/dateUtils.js) uses 23:59 to mean "any time that day".
See [Date-only tasks](FEATURES.md#date-only-tasks-and-2359) for the consequences.

## Where data is validated

| Rule | Frontend | API | Database |
| --- | --- | --- | --- |
| Task and subtask title, 200 characters | Yes | Yes | Yes, `VARCHAR(200)` |
| Title is not empty | Yes | Yes | Only rejects `NULL`, not an empty text |
| Description, 5,000 characters | Yes | Yes | No, `TEXT` has no such limit |
| Category name, 50 characters | Yes | Yes | Yes, `VARCHAR(50)` |
| Category name unique per user, ignoring case | Yes | Yes | Yes, through `nameKey` |
| Records belong to the signed-in user | No | Yes, in every query | No |
| Color is a hex code | Yes | Yes | Only the length |
| Status and priority values | Yes | Yes | Yes, enums |
| Due date between 2000 and 2099 | Yes | Yes | No |
| `completedAt` matches `status` | No | Yes | No |

**Why validate in several places?** The frontend gives fast feedback, the API protects against any client,
and the database protects against mistakes in the API.

## Prisma concepts

| Term | What it is | In TaskFlow |
| --- | --- | --- |
| Prisma schema | A text file that describes the models | [schema.prisma](../backend/prisma/schema.prisma) |
| Prisma Client | JavaScript code **generated from** the schema | `backend/generated/prisma/`, not stored in Git |
| Prisma config | Tells the Prisma command line where things are | [prisma7.config.ts](../backend/prisma7.config.ts) |
| Migration | A SQL file that changes the real tables | [backend/prisma/migrations](../backend/prisma/migrations) |

Regenerate the client after changing the Prisma schema. If the change affects the database structure,
also create and review a migration. Generating the client alone leaves the tables unchanged.

**Generating the client.** `npm run build` in `backend/` runs `prisma generate`. It reads the schema and
writes code. It does not change a database. The app and its tests both import the generated files, so run it
after installing and after each schema change.

The recorded Prisma 7.10.1 validation and generation commands loaded `prisma7.config.ts`.

## Migrations

A migration is one recorded step in the history of the tables. TaskFlow has two:

| Migration | Contents |
| --- | --- |
| `20261224153155_init_task_schema` | Both enums, the tables `Task`, `Category` and `Subtask`, their indexes and foreign keys |
| `20261226140000_add_users_and_ownership` | The tables `User` and `Session`, the owner of tasks and categories, and `nameKey` |

When Prisma applies a migration, it writes a row to a table named `_prisma_migrations`. This **migration
history** tells Prisma which steps a database already has.

**Migrations never run automatically in TaskFlow.** No install, build or start script runs them, and
[deployment.test.js](../backend/tests/deployment.test.js) checks this for the build and install scripts.

For a **new, empty, personal development database**, the existing migrations create all tables:

```bash
# In backend/, with DATABASE_URL set to the direct address of an EMPTY development database
npx prisma migrate deploy
```

For any database that already has tables or data, read the next sections first.

## Preparing a database for the login

The second migration must run **before** the new code is deployed, and the project owner runs it by hand. It deletes no row and gives no
row an owner. After it, the old code can no longer create categories, so deploy the new code soon afterwards.

1. Create a restore point or a separate Neon branch, and practise there first.
2. Set `DATABASE_URL` in your terminal to the **direct** address of the intended branch.
3. Look at the history without changing anything: `npx prisma migrate status`.
4. **If the history is empty although the tables exist** (the state of the preview branch), first check that the tables match the first
   migration. These commands only read:

   ```bash
   # In backend/. Commit 72f5596 is the last one before the login.
   git show 72f5596:backend/prisma/schema.prisma > old-schema.prisma
   npx prisma migrate diff --from-config-datasource --to-schema old-schema.prisma --script
   ```

   Continue only when the answer is "This is an empty migration". Then record the first migration as done, once, for this database:
   `npx prisma migrate resolve --applied 20261224153155_init_task_schema`. Delete `old-schema.prisma` afterwards.
   See the [risk](#risk-existing-tables-with-an-empty-migration-history) below.
5. Run `npx prisma migrate deploy`. It must apply only `20261226140000_add_users_and_ownership`.
6. Run `npx prisma migrate status` again. It must report that the database is up to date.

The SQL was tested with example rows in a temporary in-memory PostgreSQL. That does not replace the practice run on a Neon branch.

## Existing records without an owner

Tasks and categories from before the login keep `userId = NULL`. The app shows them to nobody, and nobody can change them. They are **never**
given to the first person who signs in.

To give them to one user, that user signs in once. Then run this by hand in the Neon SQL editor, after checking the branch:

```sql
-- 1. Find the right user, and see how many records have no owner.
SELECT "id", "email" FROM "User";
SELECT count(*) FROM "Task" WHERE "userId" IS NULL;
SELECT count(*) FROM "Category" WHERE "userId" IS NULL;

-- 2. Both changes together, or none. The changed rows must match the counts above.
BEGIN;
UPDATE "Category" SET "userId" = 'THE-USER-ID' WHERE "userId" IS NULL;
UPDATE "Task" SET "userId" = 'THE-USER-ID' WHERE "userId" IS NULL;
COMMIT; -- or ROLLBACK; if a number is wrong
```

If the user already has a category with the same name, PostgreSQL refuses the change. Use `ROLLBACK`, rename one of the two in the app,
and start again. When no record without an owner is left in any database, a later migration can make both `userId` columns required.

## Risk: existing tables with an empty migration history

The preview database is in this state. It was created with Neon's **schema-only branching**, which copies the
tables but not their rows. Its migration history was empty when it was inspected on 26 December 2026.

So the tables exist, but Prisma has no record of how they were made.

| What Prisma sees | What is true |
| --- | --- |
| No migration has been applied | The tables of the first migration already exist |

The tables already exist, but the history does not record the initial migration. Running
`prisma migrate deploy` can fail when the database already contains objects that the migration creates.
No such attempt was made as part of this review. First compare the schema with the migration and
review the [Prisma guide to baselining an existing database](https://www.prisma.io/docs/orm/prisma-migrate/workflows/baselining).

**Do not "fix" this quickly:**

| Command | Why it is dangerous here |
| --- | --- |
| `prisma migrate reset` | Deletes all data |
| `prisma db push` | Changes tables without recording a migration, and may drop data |
| `prisma migrate resolve --applied` | Only writes "done" into the history. If the tables differ from the migration, the history is then wrong. |
| `prisma migrate deploy` | Can fail and leave a blocking entry |

**A safe order of work:**

1. Find out which Neon branch you are connected to.
2. Look at the state without changing it, for example with `npx prisma migrate status`.
3. Compare the real tables with `schema.prisma` and the migration file.
4. Create a restore point or a separate Neon branch, and practise there.
5. If the tables match exactly, *baselining* is the documented Prisma method: marking the first migration as
   already applied. Make this a reviewed decision for one database, not a routine command.
6. If they do not match, stop and understand the difference first.
7. Repeat the checked steps on the real database, using the direct address.

The migration history of the development and production branches has not been verified in this repository.
Check each one separately.

## Environments and Neon branches

| Neon branch | Used for | Verified state |
| --- | --- | --- |
| Development | Local work | Exists |
| Preview | Vercel preview deployments | Exists. Created as schema-only. Creating and completing a task was verified. |
| Production | The future production release | Exists. The application has not been released to production. |

Check that each environment uses the correct branch URL before writing data. A preview with production credentials could change real tasks.

**Schema-only or normal branch?** A normal Neon branch starts with a copy of its parent's data, so it could
bring private tasks into a preview. A schema-only branch avoids that. In exchange, it has no rows, including
no migration history.

## Pooled and direct connections

| | Pooled address | Direct address |
| --- | --- | --- |
| How to recognise it | Host name contains `-pooler` | No `-pooler` |
| Use it for | The running application | Migrations |
| Why | Many short-lived app instances share a few database connections | Migrations need one stable session |

Both go into the same variable, `DATABASE_URL`, at different times. There is no second variable for the direct
address. [.env.example](../backend/.env.example) explains this.

There are two levels of pooling. Neon's pooler works on the server side. Each running backend also has its own
small pool in the `pg` package. TaskFlow does not set its size, so the `pg` default of 10 connections applies.

[settings.js](../backend/src/config/settings.js) sets two time limits of 10 seconds: one for connecting and one
for waiting for a query. The query limit (`query_timeout`) works in the driver. The app stops waiting, but
PostgreSQL may still finish the work.

## Backup and recovery

No backup or restore process is defined in this repository, and no restore has been tested. Before a
production release:

- [ ] Check how far back the current Neon plan can restore data.
- [ ] Practise a restore on a separate branch.
- [ ] Decide who may restore and how long it may take.
- [ ] Create a restore point before every migration.

Rolling back a Vercel deployment restores old **code**, not old **data**.

## Related documents

- [API reference](API.md)
- [Architecture](ARCHITECTURE.md)
- [Deployment](DEPLOYMENT.md)
