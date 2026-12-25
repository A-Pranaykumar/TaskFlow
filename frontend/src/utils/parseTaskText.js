import { addDaysToKey } from "./dateUtils.js";

// Matches "5pm", "5:30 pm" and "at 5pm".
const TWELVE_HOUR_TIME = /\b(?:at\s+)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])m\b/i;
// Matches "17:30" and "at 17:30".
const TWENTY_FOUR_HOUR_TIME = /\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i;
const DAY_WORD = /\b(today|tomorrow)\b/i;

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

  const dayMatch = title.match(DAY_WORD);
  if (dayMatch) {
    const isTomorrow = dayMatch[0].toLowerCase() === "tomorrow";
    dateKey = isTomorrow ? addDaysToKey(todayKey, 1) : todayKey;
    title = title.replace(dayMatch[0], " ");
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
