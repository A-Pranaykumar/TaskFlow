// Small, reusable checks used by the controllers.

// Matches IDs like "3f2b8c1e-9d4a-4b7e-a1c2-5e6f7a8b9c0d".
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Matches 6-digit hex colors like "#6366F1".
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

// Matches ISO 8601 date-times that INCLUDE a timezone, for example:
//   "2026-12-25T10:30:00.000Z"   (UTC, what JavaScript's toISOString() produces)
//   "2026-12-25T16:00:00+05:30"  (India time)
// We require the timezone so the server never has to guess which timezone was meant.
const ISO_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export function isValidUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function isValidHexColor(value) {
  return typeof value === "string" && HEX_COLOR_PATTERN.test(value);
}

// True for {...} objects, false for arrays, null, strings, numbers, etc.
export function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Returns the keys of `object` that are not in `allowedFields`.
export function findUnknownFields(object, allowedFields) {
  return Object.keys(object).filter((key) => !allowedFields.includes(key));
}

// PostgreSQL can't store the invisible "null character" (code 0) in a text.
// Normal typing never produces it, so we reject it instead of causing a database error.
// Returns an error message, or null when the text is fine.
export function checkNullCharacters(text, fieldName) {
  return text.includes("\0") ? `${fieldName} must not contain null characters` : null;
}

// Checks a required text field such as a title or name.
// Returns an error message, or null when the value is valid.
export function checkRequiredText(value, fieldName, maxLength) {
  if (typeof value !== "string" || value.trim() === "") {
    return `${fieldName} is required and cannot be empty`;
  }

  if (value.trim().length > maxLength) {
    return `${fieldName} must be ${maxLength} characters or fewer`;
  }

  return checkNullCharacters(value, fieldName);
}

// Turns an ISO date-time string into a Date object.
// Returns null when the value is not a valid date-time with a timezone.
export function parseDateTime(value) {
  if (typeof value !== "string" || !ISO_DATE_TIME_PATTERN.test(value)) {
    return null;
  }

  // JavaScript can silently turn 30 February into 2 March, so check the day ourselves.
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  // Day 0 of the next month is the last day of this month (28, 29, 30 or 31).
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) {
    return null;
  }

  const date = new Date(value);

  // new Date() gives an "Invalid Date" for impossible values like month 13.
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}
