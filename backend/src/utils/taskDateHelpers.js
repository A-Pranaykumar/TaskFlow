import { TaskStatus } from "../../generated/prisma/index.js";

// For now every user is treated as being in India (Asia/Kolkata).
// India is always UTC+5:30 and has no daylight saving time,
// so a fixed offset is enough. When users get their own timezone later,
// this is the one place to change.
const KOLKATA_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// Returns the exact moments when "today" starts and ends in India,
// as normal Date objects that can be compared with values from the database.
//
// Example: if it is 2026-12-24 at 23:00 UTC, it is already 2026-12-25 04:30 in India,
// so "today" means 2026-12-25 00:00 to 2026-12-26 00:00 India time.
export function getTodayRangeInKolkata(now = new Date()) {
  // Step 1: shift the clock forward by 5:30 so the UTC date parts show India's date.
  const kolkataClock = new Date(now.getTime() + KOLKATA_OFFSET_MS);

  // Step 2: take midnight of that date, then shift back by 5:30 to get the real moment.
  const midnightOnKolkataDate = Date.UTC(
    kolkataClock.getUTCFullYear(),
    kolkataClock.getUTCMonth(),
    kolkataClock.getUTCDate()
  );
  const startOfToday = new Date(midnightOnKolkataDate - KOLKATA_OFFSET_MS);
  const startOfTomorrow = new Date(startOfToday.getTime() + ONE_DAY_MS);

  return { startOfToday, startOfTomorrow };
}

// The website supports due dates in the years 2000 to 2099, as seen in India
// (see MIN_DATE_KEY and MAX_DATE_KEY in the frontend's dateUtils.js).
const FIRST_DUE_DATE = new Date("2000-01-01T00:00:00+05:30");
const FIRST_DATE_TOO_LATE = new Date("2100-01-01T00:00:00+05:30");

// Compares exact moments, so it doesn't matter in which timezone the date was written.
export function isSupportedDueDate(date) {
  return date >= FIRST_DUE_DATE && date < FIRST_DATE_TOO_LATE;
}

// Prisma "where" condition for tasks that are due today (India time).
export function getDueTodayCondition(now = new Date()) {
  const { startOfToday, startOfTomorrow } = getTodayRangeInKolkata(now);

  return {
    dueDate: { gte: startOfToday, lt: startOfTomorrow },
  };
}

// Prisma "where" condition for overdue tasks.
// Overdue is never stored in the database. A task is overdue when:
//   1. it has a due date,
//   2. that due date is already in the past, and
//   3. it is not completed yet.
export function getOverdueCondition(now = new Date()) {
  return {
    dueDate: { lt: now },
    status: { not: TaskStatus.COMPLETED },
  };
}

// The same overdue rule, applied to a single task object in JavaScript.
export function isTaskOverdue(task, now = new Date()) {
  if (task.dueDate === null) {
    return false;
  }

  if (task.status === TaskStatus.COMPLETED) {
    return false;
  }

  return task.dueDate < now;
}
