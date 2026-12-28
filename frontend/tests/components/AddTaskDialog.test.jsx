import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddTaskDialog from "../../src/components/AddTaskDialog.jsx";

// Friday, 25 December 2026, 12:00 in India.
const NOW = new Date("2026-12-25T12:00:00+05:30");
// Without a time, a task is due at 23:59 India time.
const END_OF_TODAY = "2026-12-25T18:29:00.000Z";
const END_OF_TOMORROW = "2026-12-26T18:29:00.000Z";

function renderDialog({ onCreate = vi.fn(), defaultDateKey = "" } = {}) {
  const onClose = vi.fn();
  render(
    <AddTaskDialog
      isOpen={true}
      onClose={onClose}
      onCreate={onCreate}
      defaultDateKey={defaultDateKey}
      now={NOW}
    />
  );
  return { user: userEvent.setup(), onCreate, onClose, input: screen.getByLabelText("Task name") };
}

function getButton(name) {
  return screen.getByRole("button", { name });
}

describe("creating a task", () => {
  test("only a name is needed", async () => {
    const { user, onCreate, onClose, input } = renderDialog();
    expect(input).toHaveFocus();

    await user.keyboard("Buy milk");
    await user.click(getButton("Add task"));

    expect(onCreate).toHaveBeenCalledExactlyOnceWith({ title: "Buy milk", dueDate: null });
    expect(onClose).toHaveBeenCalledOnce();
  });

  test.each(["{Enter}", "   {Enter}", "tomorrow{Enter}"])(
    'typing "%s" asks for a name',
    async (keys) => {
      const { user, onCreate } = renderDialog();

      await user.keyboard(keys);

      expect(screen.getByRole("alert")).toHaveTextContent("Give your task a name first.");
      expect(onCreate).not.toHaveBeenCalled();
    }
  );

  test("the error disappears when the user types", async () => {
    const { user } = renderDialog();

    await user.keyboard("{Enter}B");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("a failure keeps the window open with the text", async () => {
    const onCreate = vi.fn().mockRejectedValueOnce(new Error("Can't reach the server."));
    const { user, onClose, input } = renderDialog({ onCreate });

    await user.keyboard("Buy milk{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server.");
    expect(input).toHaveValue("Buy milk");
    expect(onClose).not.toHaveBeenCalled();

    // The second attempt works.
    onCreate.mockResolvedValueOnce();
    await user.click(getButton("Add task"));
    expect(onCreate).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("pressing Enter twice creates only one task", async () => {
    const answer = Promise.withResolvers();
    const onCreate = vi.fn(() => answer.promise);
    const { user } = renderDialog({ onCreate });

    await user.keyboard("Buy milk{Enter}{Enter}");

    expect(onCreate).toHaveBeenCalledOnce();
    expect(getButton("Add task")).toBeDisabled();
  });
});

describe("the due date", () => {
  test("is found in the text", async () => {
    const { user, onCreate } = renderDialog();

    await user.keyboard("Call mum tomorrow 5pm");
    expect(getButton(/^Due Tomorrow, 5:00\sPM/)).toBeInTheDocument();

    await user.keyboard("{Enter}");
    expect(onCreate).toHaveBeenCalledWith({
      title: "Call mum",
      dueDate: "2026-12-26T11:30:00.000Z",
    });
  });

  test("is today when only a time was typed", async () => {
    const { user, onCreate } = renderDialog();

    await user.keyboard("Call mum 5pm{Enter}");

    expect(onCreate).toHaveBeenCalledWith({
      title: "Call mum",
      dueDate: "2026-12-25T11:30:00.000Z",
    });
  });

  test("can be removed, and the words then stay in the title", async () => {
    const { user, onCreate } = renderDialog();

    await user.keyboard("Write about today");
    await user.click(getButton(/Remove the due date/));
    await user.keyboard("{Enter}");

    expect(onCreate).toHaveBeenCalledWith({ title: "Write about today", dueDate: null });
  });

  test("a name such as USA Today is not a date", async () => {
    const { user, onCreate } = renderDialog();

    await user.keyboard("Read USA Today");
    expect(screen.queryByRole("button", { name: /Remove the due date/ })).not.toBeInTheDocument();
    await user.keyboard("{Enter}");

    expect(onCreate).toHaveBeenCalledWith({ title: "Read USA Today", dueDate: null });
  });

  test.each([
    "Read today's news",
    "Today-based analysis",
    "Meeting from 5pm to 6pm",
    "Meeting 5pm-6pm",
  ])('"%s" keeps its full name and gets no date', async (text) => {
    const { user, onCreate } = renderDialog();

    await user.keyboard(text);
    expect(screen.queryByRole("button", { name: /Remove the due date/ })).not.toBeInTheDocument();
    await user.keyboard("{Enter}");

    expect(onCreate).toHaveBeenCalledWith({ title: text, dueDate: null });
  });

  test("a time range keeps its text, while the day is still found", async () => {
    const { user, onCreate } = renderDialog();

    await user.keyboard("Meeting tomorrow 5pm to 6pm{Enter}");

    expect(onCreate).toHaveBeenCalledWith({
      title: "Meeting 5pm to 6pm",
      dueDate: END_OF_TOMORROW,
    });
  });

  test("Today and Tomorrow work like switches", async () => {
    const { user, onCreate } = renderDialog();
    await user.keyboard("Buy milk");

    await user.click(getButton("Today"));
    expect(getButton("Today")).toHaveAttribute("aria-pressed", "true");
    await user.click(getButton("Today"));
    expect(getButton("Today")).toHaveAttribute("aria-pressed", "false");

    await user.click(getButton("Tomorrow"));
    await user.click(getButton("Add task"));
    expect(onCreate).toHaveBeenCalledWith({ title: "Buy milk", dueDate: END_OF_TOMORROW });
  });

  test("the newest choice wins: typing after pressing a button", async () => {
    const { user, onCreate } = renderDialog();

    await user.click(getButton("Today"));
    await user.keyboard("Buy milk tomorrow{Enter}");

    expect(onCreate).toHaveBeenCalledWith({ title: "Buy milk", dueDate: END_OF_TOMORROW });
  });

  describe("after removing a date that was not typed", () => {
    const TODAY = "2026-12-25";
    const TOMORROW = "2026-12-26";

    test.each([
      ["the Today switch", TODAY, "Today"],
      ["the date button", TODAY, /Remove the due date/],
      ["the Tomorrow switch", TOMORROW, "Tomorrow"],
    ])("typed dates are still found (%s)", async (description, defaultDateKey, buttonName) => {
      const { user, onCreate } = renderDialog({ defaultDateKey });

      await user.click(getButton(buttonName));
      await user.keyboard("Call mum tomorrow 5pm");
      expect(getButton(/^Due Tomorrow, 5:00\sPM/)).toBeInTheDocument();
      await user.keyboard("{Enter}");

      expect(onCreate).toHaveBeenCalledWith({
        title: "Call mum",
        dueDate: "2026-12-26T11:30:00.000Z",
      });
    });

    test("they are also found when the name was typed before", async () => {
      const { user, onCreate } = renderDialog({ defaultDateKey: TODAY });

      await user.keyboard("Buy milk");
      await user.click(getButton("Today"));
      await user.keyboard(" tomorrow{Enter}");

      expect(onCreate).toHaveBeenCalledWith({ title: "Buy milk", dueDate: END_OF_TOMORROW });
    });

    test("they are also found after choosing and removing another day", async () => {
      const { user, onCreate } = renderDialog({ defaultDateKey: TOMORROW });

      await user.click(getButton("Choose date and time"));
      fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2027-01-03" } });
      await user.click(getButton(/Remove the due date/));
      // Without a day, a time means today.
      await user.keyboard("Call mum 5pm{Enter}");

      expect(onCreate).toHaveBeenCalledWith({
        title: "Call mum",
        dueDate: "2026-12-25T11:30:00.000Z",
      });
    });

    test("a typed date can be removed as well, and its words stay", async () => {
      const { user, onCreate } = renderDialog({ defaultDateKey: TODAY });

      await user.click(getButton("Today"));
      await user.keyboard("Write about tomorrow");
      await user.click(getButton(/^Due Tomorrow/));
      await user.keyboard("{Enter}");

      expect(onCreate).toHaveBeenCalledWith({ title: "Write about tomorrow", dueDate: null });
    });

    test("the task has no date when none is typed", async () => {
      const { user, onCreate } = renderDialog({ defaultDateKey: TODAY });

      await user.click(getButton("Today"));
      await user.keyboard("Buy milk{Enter}");

      expect(onCreate).toHaveBeenCalledWith({ title: "Buy milk", dueDate: null });
    });
  });

  describe("after removing a date that was typed", () => {
    test.each(["Write about today", "Write about 5pm", "Write about tomorrow 5pm"])(
      '"%s" stays the name, also while typing on',
      async (text) => {
        const { user, onCreate } = renderDialog();

        await user.keyboard(text);
        await user.click(getButton(/Remove the due date/));
        await user.keyboard(" again{Enter}");

        expect(onCreate).toHaveBeenCalledWith({ title: `${text} again`, dueDate: null });
      }
    );

    test("a day chosen later wins, and the words still stay", async () => {
      const { user, onCreate } = renderDialog();

      await user.keyboard("Write about today");
      await user.click(getButton("Today"));
      await user.click(getButton("Tomorrow"));
      await user.keyboard("{Enter}");

      expect(onCreate).toHaveBeenCalledWith({
        title: "Write about today",
        dueDate: END_OF_TOMORROW,
      });
    });

    test("clearing the field starts again with recognition", async () => {
      const { user, onCreate, input } = renderDialog();

      await user.keyboard("Write about today");
      await user.click(getButton(/Remove the due date/));
      await user.clear(input);
      await user.keyboard("Buy milk tomorrow{Enter}");

      expect(onCreate).toHaveBeenCalledWith({ title: "Buy milk", dueDate: END_OF_TOMORROW });
    });
  });

  test("the newest choice wins between typing and the date field", async () => {
    const { user, onCreate, input } = renderDialog();
    await user.keyboard("Buy milk tomorrow");
    await user.click(getButton("Choose date and time"));

    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2027-01-03" } });
    expect(getButton(/^Due 3 Jan 2027/)).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "Buy milk today{Enter}");
    expect(onCreate).toHaveBeenCalledWith({ title: "Buy milk", dueDate: END_OF_TODAY });
  });

  test("starts with the day of the current view", async () => {
    const { user, onCreate } = renderDialog({ defaultDateKey: "2026-12-25" });
    expect(getButton("Today")).toHaveAttribute("aria-pressed", "true");

    await user.keyboard("Buy milk{Enter}");

    expect(onCreate).toHaveBeenCalledWith({ title: "Buy milk", dueDate: END_OF_TODAY });
  });

  test("can be chosen with the date and time fields", async () => {
    const { user, onCreate } = renderDialog();
    await user.keyboard("Buy milk");

    await user.click(getButton("Choose date and time"));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2027-01-03" } });
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: "09:30" } });
    await user.click(getButton("Add task"));

    expect(onCreate).toHaveBeenCalledWith({
      title: "Buy milk",
      dueDate: "2027-01-03T04:00:00.000Z",
    });
  });

  test("an unfinished year is not accepted", async () => {
    const { user, onCreate } = renderDialog();
    await user.keyboard("Buy milk");

    await user.click(getButton("Choose date and time"));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "0002-12-25" } });
    await user.click(getButton("Add task"));

    expect(screen.getByRole("alert")).toHaveTextContent("Please check the date.");
    expect(onCreate).not.toHaveBeenCalled();
  });
});
