import { addDaysToKey } from "./dateUtils.js";

// Matches "5pm", "5:30 pm" and "at 5pm".
const TWELVE_HOUR_TIME = /\b(?:at\s+)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])m\b/i;
// Matches "17:30" and "at 17:30".
const TWENTY_FOUR_HOUR_TIME = /\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i;
const DAY_WORDS = /\b(today|tomorrow)\b/gi;
// Matches text that ends with a capitalised word which is not the very first word.
const ENDS_WITH_NAME = /\S\s+[A-Z]\S*\s+$/;

// Finds the first "today" or "tomorrow" that is meant as a date.
//
// "Today" right after another capitalised word is probably a name, as in
// "Read USA Today", so it stays in the title. "Buy milk Today" is still a date.
function findDayWord(text) {
  for (const match of text.matchAll(DAY_WORDS)) {
    const textBefore = text.slice(0, match.index);
    const isPartOfName = match[0] === "Today" && ENDS_WITH_NAME.test(textBefore);
    if (!isPartOfName) {
      return match;
    }
  }
  return null;
}

// Finds a date and a time inside the text the user typed.
//
// "Call mum tomorrow 5pm" becomes:
//   { title: "Call mum", dateKey: "2026-12-26", time: "17:00" }
//
// dateKey and time are empty strings when nothing was found.
export function parseTaskText(text, todayKey) {
  let title = text;
  let dateKey = "";
  let time = "";

  const dayMatch = findDayWord(title);
  if (dayMatch) {
    const isTomorrow = dayMatch[0].toLowerCase() === "tomorrow";
    dateKey = isTomorrow ? addDaysToKey(todayKey, 1) : todayKey;

    const textBefore = title.slice(0, dayMatch.index);
    const textAfter = title.slice(dayMatch.index + dayMatch[0].length);
    title = `${textBefore} ${textAfter}`;
  }

  const twelveHourMatch = title.match(TWELVE_HOUR_TIME);
  const twentyFourHourMatch = title.match(TWENTY_FOUR_HOUR_TIME);

  if (twelveHourMatch) {
    // 12am is hour 0 and 12pm is hour 12, so 12 counts as 0 before adding the afternoon.
    let hour = Number(twelveHourMatch[1]) % 12;
    if (twelveHourMatch[3].toLowerCase() === "p") {
      hour += 12;
    }
    time = `${String(hour).padStart(2, "0")}:${twelveHourMatch[2] || "00"}`;
    title = title.replace(twelveHourMatch[0], " ");
  } else if (twentyFourHourMatch) {
    time = `${twentyFourHourMatch[1].padStart(2, "0")}:${twentyFourHourMatch[2]}`;
    title = title.replace(twentyFourHourMatch[0], " ");
  }

  // Removing words can leave double spaces behind.
  title = title.trim().replace(/\s+/g, " ");

  return { title, dateKey, time };
}
