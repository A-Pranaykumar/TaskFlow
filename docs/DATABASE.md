# TaskFlow database

This document describes the PostgreSQL database behind TaskFlow: its tables, relationships, rules,
migrations and risks. The source of truth is
[schema.prisma](../backend/prisma/schema.prisma) and the one existing migration,
[20261224153155_init_task_schema](../backend/prisma/migrations/20261224153155_init_task_schema/migration.sql).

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
- [Risk: existing tables with an empty migration history](#risk-existing-tables-with-an-empty-migration-history)
- [Environments and Neon branches](#environments-and-neon-branches)
- [Pooled and direct connections](#pooled-and-direct-connections)
- [Backup and recovery](#backup-and-recovery)
- [Future: login and task ownership](#future-login-and-task-ownership)

## Overview

| Part | Responsibility |
| --- | --- |
| PostgreSQL | Stores the rows and enforces types, required columns, uniqueness and foreign keys |
| Neon | Hosts PostgreSQL in the cloud and provides separate database branches |
| Prisma ORM | Describes the tables in one schema file, generates the client code and manages migrations |
| `pg` with `@prisma/adapter-pg` | The driver that opens the actual connections |
| [config/prisma.js](../backend/src/config/prisma.js) | Creates the one shared Prisma Client that all controllers import |

There are three tables: `Task`, `Category` and `Subtask`. There is **no user table**. All tasks
belong to one shared list.

## Entity relationship diagram

```mermaid
erDiagram
    Category |o--o{ Task : "groups"
    Task ||--o{ Subtask : "contains"

    Category {
        uuid id PK
        varchar name UK "max 50"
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
    }
    Subtask {
        uuid id PK
        varchar title "max 200"
        boolean isCompleted "default false"
        timestamptz createdAt
        uuid taskId FK
    }
```

**In simple English:** a category can group many tasks, or none. A task belongs to one category at
most, and may have no category. A task can contain many subtasks, and every subtask belongs to
exactly one task.

## Data dictionary

"Set by" shows who fills in the value when the API creates a row.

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

"Overdue" is **not** a column. [taskDateHelpers.js](../backend/src/utils/taskDateHelpers.js)
calculates it when data is read. A stored flag would be wrong as soon as time passes.

### Category

A label such as "Work" that groups tasks.

| Field | PostgreSQL type | Required | Default | Set by | Meaning |
| --- | --- | --- | --- | --- | --- |
| `id` | `UUID` | Yes | Random UUID | Prisma Client | Primary key |
| `name` | `VARCHAR(50)` | Yes | None | Client | Unique name |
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
| `Task_pkey`, `Category_pkey`, `Subtask_pkey` | Primary key | `id` | Identifies each row |
| `Category_name_key` | Unique index | `Category.name` | Prevents two categories with exactly the same name |
| `Task_categoryId_idx` | Index | `Task.categoryId` | Finds the tasks of a category |
| `Task_status_dueDate_idx` | Index | `Task.status`, `Task.dueDate` | Supports filtering by status and due date |
| `Subtask_taskId_idx` | Index | `Subtask.taskId` | Loads the subtasks of a task |
| `Task_categoryId_fkey` | Foreign key | `Task.categoryId` to `Category.id` | `ON DELETE SET NULL`, `ON UPDATE CASCADE` |
| `Subtask_taskId_fkey` | Foreign key | `Subtask.taskId` to `Task.id` | `ON DELETE CASCADE`, `ON UPDATE CASCADE` |

An index is like the index of a book: it lets the database find rows without reading the whole table.
Text search on `title` and `description` has no special index, so it reads more rows as the table grows.

## Relationships and deletion

| Relationship | Cardinality | When the parent is deleted |
| --- | --- | --- |
| `Category` to `Task` | One to many, optional | The tasks stay and `categoryId` becomes `NULL` |
| `Task` to `Subtask` | One to many, required | The subtasks are deleted too |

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
| Category name unique, ignoring case | Yes | Yes | Only exact duplicates |
| Color is a hex code | Yes | Yes | Only the length |
| Status and priority values | Yes | Yes | Yes, enums |
| Due date between 2000 and 2099 | Yes | Yes | No |
| `completedAt` matches `status` | No | Yes | No |

**Known gap:** two requests that create "Work" and "work" at the same moment could both pass the API check,
and the case-sensitive unique index would accept both.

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

A migration is one recorded step in the history of the tables. TaskFlow has one:

| Migration | Contents |
| --- | --- |
| `20261224153155_init_task_schema` | Both enums, all three tables, the indexes and the foreign keys |

When Prisma applies a migration, it writes a row to a table named `_prisma_migrations`. This **migration
history** tells Prisma which steps a database already has.

**Migrations never run automatically in TaskFlow.** No install, build or start script runs them, and
[deployment.test.js](../backend/tests/deployment.test.js) checks this for the build and install scripts.

For a **new, empty, personal development database**, the existing migration creates all tables:

```bash
# In backend/, with DATABASE_URL set to the direct address of an EMPTY development database
npx prisma migrate deploy
```

For any database that already has tables or data, read the next section first.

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

## Future: login and task ownership

**Planned, not implemented.** There is no user model and no owner column today. These are questions to answer,
not a final design:

- **Who owns a category?** If categories become personal, `Category.name` can no longer be unique for everyone.
  It must be unique per owner.
- **What happens to existing tasks?** They have no owner. They must be assigned or removed before an owner column
  can be required.
- **Do subtasks need an owner?** They could inherit it from their task.
- **Which indexes are needed?** Most queries will start with the owner.
- **Where is ownership enforced?** Every query must be limited to the current user, including reads by ID.
- **What happens when a user is deleted?** This needs a deliberate deletion rule.
- **Which time zone does a user have?** India is currently fixed in the code.

A gradual change is safest: add an optional column, fill it, check it, and only then make it required.

## Related documents

- [API reference](API.md)
- [Architecture](ARCHITECTURE.md)
- [Deployment](DEPLOYMENT.md)
