import { describe, expect, test } from "vitest";
import { parseTaskText } from "../../src/utils/parseTaskText.js";

const TODAY = "2026-12-25";
const TOMORROW = "2026-12-26";

describe("finding a day", () => {
  test.each([
    ["Buy milk today", "Buy milk", TODAY],
    ["Buy milk tomorrow", "Buy milk", TOMORROW],
    ["TOMORROW buy milk", "buy milk", TOMORROW],
    ["Buy tomorrow milk", "Buy milk", TOMORROW],
    ["Buy milk", "Buy milk", ""],
    // Only whole words count.
    ["Read todayish news", "Read todayish news", ""],
  ])('"%s"', (text, title, dateKey) => {
    expect(parseTaskText(text, TODAY)).toEqual({ title, dateKey, time: "" });
  });

  test("tomorrow can be in the next year", () => {
    expect(parseTaskText("Rest tomorrow", "2026-12-31").dateKey).toBe("2027-01-01");
  });
});

describe('"Today" as part of a name', () => {
  test.each(["Read USA Today", "Renew Psychology Today subscription"])(
    '"%s" stays unchanged',
    (text) => {
      expect(parseTaskText(text, TODAY)).toEqual({ title: text, dateKey: "", time: "" });
    }
  );

  test.each([
    ["Read USA Today tomorrow", "Read USA Today", TOMORROW],
    ["Read USA Today today", "Read USA Today", TODAY],
    ["Today read USA Today", "read USA Today", TODAY],
  ])('"%s" still finds the real date', (text, title, dateKey) => {
    expect(parseTaskText(text, TODAY)).toEqual({ title, dateKey, time: "" });
  });

  test.each([
    ["Buy milk Today", "Buy milk", TODAY],
    ["Meeting Today", "Meeting", TODAY],
    ["BUY MILK TODAY", "BUY MILK", TODAY],
    ["Call Mum today", "Call Mum", TODAY],
    ["Call Mum Tomorrow", "Call Mum", TOMORROW],
  ])('"%s" is still a date', (text, title, dateKey) => {
    expect(parseTaskText(text, TODAY)).toEqual({ title, dateKey, time: "" });
  });
});

describe("finding a time", () => {
  test.each([
    ["Call mum 5pm", "17:00"],
    ["Call mum 5 PM", "17:00"],
    ["Call mum 5:30 pm", "17:30"],
    ["Call mum at 5pm", "17:00"],
    ["Call mum 9am", "09:00"],
    ["Call mum 12am", "00:00"],
    ["Call mum 12:30am", "00:30"],
    ["Call mum 12pm", "12:00"],
    ["Call mum 17:30", "17:30"],
    ["Call mum at 9:05", "09:05"],
    ["Call mum 0:00", "00:00"],
    ["Call mum 23:59", "23:59"],
  ])('"%s" -> %s', (text, time) => {
    // A time alone doesn't choose a day. The "New task" window then uses today.
    expect(parseTaskText(text, TODAY)).toEqual({ title: "Call mum", dateKey: "", time });
  });

  test.each([
    "Call mum 24:00",
    "Call mum 9:75",
    "Call mum 13pm",
    "Buy 5 apples",
    "Read chapter 12",
  ])('does not find a time in "%s"', (text) => {
    expect(parseTaskText(text, TODAY)).toEqual({ title: text, dateKey: "", time: "" });
  });
});

describe("day and time together", () => {
  test.each(["Call mum tomorrow 5pm", "tomorrow 5pm Call mum", "Call mum at 5pm tomorrow"])(
    '"%s"',
    (text) => {
      expect(parseTaskText(text, TODAY)).toEqual({
        title: "Call mum",
        dateKey: TOMORROW,
        time: "17:00",
      });
    }
  );

  test("the title is empty when only a day and time were typed", () => {
    expect(parseTaskText("tomorrow 5pm", TODAY).title).toBe("");
  });
});

describe("text that only looks like a date or time stays unchanged", () => {
  test.each([
    // Possessive words, with a straight and a curly apostrophe.
    "Read today's news",
    "Read today’s news",
    "Prepare tomorrow's presentation",
    "Prepare tomorrow’s presentation",
    "Today's plan",
    // Words joined with a hyphen, dash or slash.
    "Today-based analysis",
    "Order same-today delivery",
    "Compare today–tomorrow prices",
    "Plan today/tomorrow menu",
    // Two days: we can't know which one is meant.
    "Call mum today or tomorrow",
    // Time ranges and several times.
    "Meeting from 5pm to 6pm",
    "Meeting 5pm-6pm",
    "Meeting 5pm - 6pm",
    "Meeting 5pm–6pm",
    "Meeting 5-6pm",
    "Meeting from 5 to 6pm",
    "Meeting between 5 and 6pm",
    "Meeting 5pm to 6",
    "Meeting between 5pm and 6",
    "Meeting 5pm until 6:30pm",
    "Lunch 12:30-13:30",
    "Lunch 12:30 to 13:30",
    "Call mum 5pm or 6pm",
    // "p.m." is not supported, so 5:30 alone would be the wrong time.
    "Call mum 5:30 p.m.",
    // Only "10pm" would be found here.
    "Call mum 5.10pm",
  ])('"%s"', (text) => {
    expect(parseTaskText(text, TODAY)).toEqual({ title: text, dateKey: "", time: "" });
  });

  test.each([
    ["Meeting tomorrow 5pm to 6pm", "Meeting 5pm to 6pm", TOMORROW, ""],
    ["Read today's news tomorrow", "Read today's news", TOMORROW, ""],
    ["Read today's news at 5pm", "Read today's news", "", "17:00"],
    [
      "Prepare tomorrow's presentation today 9:30",
      "Prepare tomorrow's presentation",
      TODAY,
      "09:30",
    ],
  ])('"%s": the clear part is still found', (text, title, dateKey, time) => {
    expect(parseTaskText(text, TODAY)).toEqual({ title, dateKey, time });
  });
});

test.each([
  ["Call mum tomorrow 5pm", "Call mum", TOMORROW, "17:00"],
  ["Buy milk today", "Buy milk", TODAY, ""],
  ["tomorrow", "", TOMORROW, ""],
  ["Standup at 10:30am", "Standup", "", "10:30"],
  ["Buy milk - today", "Buy milk -", TODAY, ""],
  ["Buy 5 apples 5pm", "Buy 5 apples", "", "17:00"],
])('"%s" works as before', (text, title, dateKey, time) => {
  expect(parseTaskText(text, TODAY)).toEqual({ title, dateKey, time });
});

test("removes extra spaces and accepts an empty text", () => {
  expect(parseTaskText("  Buy   milk  ", TODAY).title).toBe("Buy milk");
  expect(parseTaskText("", TODAY)).toEqual({ title: "", dateKey: "", time: "" });
});
