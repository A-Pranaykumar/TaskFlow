import { addDaysToKey } from "./dateUtils.js";

// Matches "5pm", "5:30 pm" and "at 5pm" (groups 1-3), or "17:30" and "at 17:30" (groups 4-5).
const TIMES =
  /\b(?:at\s+)?(?:(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])m|([01]?\d|2[0-3]):([0-5]\d))\b/gi;
const DAY_WORDS = /\b(today|tomorrow)\b/gi;
// Matches text that ends with a capitalised word which is not the very first word.
const ENDS_WITH_NAME = /\S\s+[A-Z]\S*\s+$/;
// These characters connect a word to its neighbour, as in "today's" and "today-based".
const CONNECTING_CHARACTERS = /['’\-–—/]/;
// The text before a time shows that it is the end of a range ("5 to 6pm") or the
// last part of a longer number ("5.10pm").
const ENDS_LIKE_RANGE = /\d(?:\.|\s*(?:[-–—]|\b(?:to|until|till|and|or)\b)\s*)$/i;
// The text after a time shows that it is the start of a range ("5pm to 6"),
// or that "p.m." follows, which we don't support.
const STARTS_LIKE_RANGE = /^\s*(?:(?:[-–—]|(?:to|until|till|and|or)\b)\s*\d|[ap]\.)/i;

// Example: the "today" in "Read today's news" is not a date.
function isPartOfLongerWord(textBefore, textAfter) {
  return (
    CONNECTING_CHARACTERS.test(textBefore.slice(-1)) ||
    CONNECTING_CHARACTERS.test(textAfter.slice(0, 1))
  );
}

// Splits the text around a match.
function getTextAround(text, match) {
  return {
    textBefore: text.slice(0, match.index),
    textAfter: text.slice(match.index + match[0].length),
  };
}

// Finds the "today" or "tomorrow" that is meant as a date.
// With two of them we can't know which one is meant, so none is used.
//
// "Today" right after another capitalised word is probably a name, as in
// "Read USA Today", so it stays in the title. "Buy milk Today" is still a date.
function findDayWord(text) {
  const dayWords = [...text.matchAll(DAY_WORDS)].filter((match) => {
    const { textBefore, textAfter } = getTextAround(text, match);
    const isPartOfName = match[0] === "Today" && ENDS_WITH_NAME.test(textBefore);
    return !isPartOfName && !isPartOfLongerWord(textBefore, textAfter);
  });
  return dayWords.length === 1 ? dayWords[0] : null;
}

// Finds the time in the text. A task has only one time, so ranges such as
// "5pm to 6pm" and several times are not used. They stay in the title.
function findTime(text) {
  const times = [...text.matchAll(TIMES)];
  if (times.length !== 1) {
    return null;
  }

  const { textBefore, textAfter } = getTextAround(text, times[0]);
  const isRange = ENDS_LIKE_RANGE.test(textBefore) || STARTS_LIKE_RANGE.test(textAfter);
  return isRange || isPartOfLongerWord(textBefore, textAfter) ? null : times[0];
}

// Makes "17:00" from a match of TIMES.
function getTimeText(match) {
  const [, twelveHour, twelveHourMinutes, amOrPm, fullHour, fullHourMinutes] = match;
  if (fullHour) {
    return `${fullHour.padStart(2, "0")}:${fullHourMinutes}`;
  }

  // 12am is hour 0 and 12pm is hour 12, so 12 counts as 0 before adding the afternoon.
  let hour = Number(twelveHour) % 12;
  if (amOrPm.toLowerCase() === "p") {
    hour += 12;
  }
  return `${String(hour).padStart(2, "0")}:${twelveHourMinutes || "00"}`;
}

function removeMatch(text, match) {
  const { textBefore, textAfter } = getTextAround(text, match);
  return `${textBefore} ${textAfter}`;
}

// Finds a date and a time inside the text the user typed.
//
// "Call mum tomorrow 5pm" becomes:
//   { title: "Call mum", dateKey: "2026-12-26", time: "17:00" }
//
// dateKey and time are empty strings when nothing was found.
// When we are not sure, the text stays as it is: a missing date is easy to add,
// but a changed title is easy to overlook.
export function parseTaskText(text, todayKey) {
  let title = text;
  let dateKey = "";
  let time = "";

  const dayMatch = findDayWord(title);
  if (dayMatch) {
    const isTomorrow = dayMatch[0].toLowerCase() === "tomorrow";
    dateKey = isTomorrow ? addDaysToKey(todayKey, 1) : todayKey;
    title = removeMatch(title, dayMatch);
  }

  const timeMatch = findTime(title);
  if (timeMatch) {
    time = getTimeText(timeMatch);
    title = removeMatch(title, timeMatch);
  }

  // Removing words can leave double spaces behind.
  title = title.trim().replace(/\s+/g, " ");

  return { title, dateKey, time };
}
