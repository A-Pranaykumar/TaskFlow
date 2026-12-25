import {
  addDays,
  differenceInCalendarDays,
  format,
  formatDistance,
  parseISO,
  startOfWeek,
} from "date-fns";

// The backend uses India time (Asia/Kolkata) for "today", "upcoming" and "overdue".
// The frontend uses the same timezone everywhere, so the two always agree,
// even if this browser happens to be set to a different timezone.
export const APP_TIME_ZONE = "Asia/Kolkata";
const APP_UTC_OFFSET = "+05:30";

// When the user picks a date but no time, we save 23:59 that day.
// This means "any time that day": the task only becomes overdue once the day is over.
const END_OF_DAY_TIME = "23:59";

// Reads the year, month, day, hour and minute of a moment as seen in India.
const kolkataPartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const kolkataTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});

function getKolkataParts(date) {
  const parts = {};
  for (const part of kolkataPartsFormatter.formatToParts(date)) {
    parts[part.type] = part.value;
  }
  return parts;
}

// ------------------------------------------------------
// DATE KEYS
// A "date key" is a calendar day written as "2026-12-25".
// Keys are easy to compare, store and use as React keys.
// ------------------------------------------------------

// The India calendar day of a moment, for example "2026-12-25".
export function getDateKey(date) {
  const parts = getKolkataParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// The India clock time of a moment, for example "14:30".
export function getTimeValue(date) {
  const parts = getKolkataParts(date);
  return `${parts.hour}:${parts.minute}`;
}

export function getKolkataHour(date) {
  return Number(getKolkataParts(date).hour);
}

// date-fns works with Date objects. For pure calendar maths (adding days,
// weekday names) we turn a key into a local "calendar date" and back again.
function keyToCalendarDate(dateKey) {
  return parseISO(dateKey);
}

function calendarDateToKey(calendarDate) {
  return format(calendarDate, "yyyy-MM-dd");
}

export function addDaysToKey(dateKey, numberOfDays) {
  return calendarDateToKey(addDays(keyToCalendarDate(dateKey), numberOfDays));
}

// How many days from fromKey to toKey (negative when toKey is earlier).
export function getDaysBetweenKeys(fromKey, toKey) {
  return differenceInCalendarDays(keyToCalendarDate(toKey), keyToCalendarDate(fromKey));
}

// The 7 keys (Monday to Sunday) of the week that contains dateKey.
export function getWeekDateKeys(dateKey) {
  const monday = startOfWeek(keyToCalendarDate(dateKey), { weekStartsOn: 1 });
  const weekKeys = [];
  for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
    weekKeys.push(calendarDateToKey(addDays(monday, dayIndex)));
  }
  return weekKeys;
}

// Formats a key with a date-fns pattern, for example ("2026-12-25", "EEE") -> "Fri".
export function formatDateKey(dateKey, pattern) {
  return format(keyToCalendarDate(dateKey), pattern);
}

// ------------------------------------------------------
// DUE DATES
// ------------------------------------------------------

// Turns a date ("2026-12-25") and an optional time ("14:30") chosen in India
// into the ISO string with timezone that the backend expects.
export function buildDueDateIso(dateKey, timeValue) {
  let time = timeValue;
  if (!time) {
    time = END_OF_DAY_TIME;
  }
  return new Date(`${dateKey}T${time}:00${APP_UTC_OFFSET}`).toISOString();
}

// False when the due date was saved without a specific time (see END_OF_DAY_TIME).
export function hasSpecificTime(isoString) {
  return getTimeValue(new Date(isoString)) !== END_OF_DAY_TIME;
}

export function formatTime(isoString) {
  return kolkataTimeFormatter.format(new Date(isoString));
}

// A short, friendly label: "Today", "Tomorrow, 5:30 PM", "Monday", "3 Jan".
export function formatDueLabel(isoString, now) {
  const dueKey = getDateKey(new Date(isoString));
  const todayKey = getDateKey(now);
  const dayDifference = getDaysBetweenKeys(todayKey, dueKey);

  let dayLabel;
  if (dayDifference === 0) {
    dayLabel = "Today";
  } else if (dayDifference === 1) {
    dayLabel = "Tomorrow";
  } else if (dayDifference === -1) {
    dayLabel = "Yesterday";
  } else if (dayDifference > 1 && dayDifference < 7) {
    dayLabel = formatDateKey(dueKey, "EEEE");
  } else if (dueKey.slice(0, 4) === todayKey.slice(0, 4)) {
    dayLabel = formatDateKey(dueKey, "d MMM");
  } else {
    dayLabel = formatDateKey(dueKey, "d MMM yyyy");
  }

  if (hasSpecificTime(isoString)) {
    return `${dayLabel}, ${formatTime(isoString)}`;
  }
  return dayLabel;
}

// "Thursday, 24 December"
export function formatLongDate(now) {
  return formatDateKey(getDateKey(now), "EEEE, d MMMM");
}

// "3 days ago", "about 2 hours ago"
export function formatTimeAgo(isoString, now) {
  return formatDistance(new Date(isoString), now, { addSuffix: true });
}

export function getGreeting(now) {
  const hour = getKolkataHour(now);

  if (hour >= 5 && hour < 12) {
    return "Good morning";
  }
  if (hour >= 12 && hour < 17) {
    return "Good afternoon";
  }
  if (hour >= 17 && hour < 22) {
    return "Good evening";
  }
  return "Working late";
}
