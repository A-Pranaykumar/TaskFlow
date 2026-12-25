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

  test.each(["Call mum 24:00", "Call mum 9:75", "Call mum 13pm", "Buy 5 apples", "Read chapter 12"])(
    'does not find a time in "%s"',
    (text) => {
      expect(parseTaskText(text, TODAY)).toEqual({ title: text, dateKey: "", time: "" });
    }
  );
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

test("removes extra spaces and accepts an empty text", () => {
  expect(parseTaskText("  Buy   milk  ", TODAY).title).toBe("Buy milk");
  expect(parseTaskText("", TODAY)).toEqual({ title: "", dateKey: "", time: "" });
});
