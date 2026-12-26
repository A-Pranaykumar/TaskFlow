import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Dropdown from "../../src/components/Dropdown.jsx";
import SearchBar from "../../src/components/SearchBar.jsx";
import ViewToolbar from "../../src/components/ViewToolbar.jsx";

// ------------------------------------------------------
// DROPDOWN
// ------------------------------------------------------

test("a Dropdown with actions shows none of them as selected", async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  render(
    <Dropdown
      buttonLabel="Account"
      buttonContent="A"
      items={[{ value: "signOut", label: "Sign out" }]}
      onSelect={onSelect}
    />
  );

  await user.click(screen.getByRole("button", { name: "Account" }));
  const action = screen.getByRole("button", { name: "Sign out" });
  expect(action).not.toHaveAttribute("aria-pressed");
  expect(action).toHaveFocus();

  await user.keyboard("{Enter}");
  expect(onSelect).toHaveBeenCalledWith("signOut");
});

describe("Dropdown", () => {
  function renderDropdown() {
    const onSelect = vi.fn();
    render(
      <>
        <Dropdown
          buttonLabel="Sort tasks"
          buttonContent="Sort"
          items={[
            { value: "name", label: "Name" },
            { value: "date", label: "Date" },
          ]}
          selectedValue="date"
          onSelect={onSelect}
        />
        <button type="button">Outside</button>
      </>
    );
    return { user: userEvent.setup(), onSelect };
  }

  function getMainButton() {
    return screen.getByRole("button", { name: "Sort tasks" });
  }

  test("opens, marks the current choice and moves the focus to it", async () => {
    const { user } = renderDropdown();
    expect(screen.queryByRole("button", { name: "Name" })).not.toBeInTheDocument();

    await user.click(getMainButton());

    expect(getMainButton()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Name" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Date" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Date" })).toHaveFocus();
  });

  test("choosing something closes the menu and returns the focus", async () => {
    const { user, onSelect } = renderDropdown();

    await user.click(getMainButton());
    await user.click(screen.getByRole("button", { name: "Name" }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith("name");
    expect(getMainButton()).toHaveAttribute("aria-expanded", "false");
    expect(getMainButton()).toHaveFocus();
  });

  test("Escape closes the menu without choosing", async () => {
    const { user, onSelect } = renderDropdown();

    await user.click(getMainButton());
    await user.keyboard("{Escape}");

    expect(getMainButton()).toHaveAttribute("aria-expanded", "false");
    expect(getMainButton()).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });

  test("a click outside closes the menu", async () => {
    const { user } = renderDropdown();

    await user.click(getMainButton());
    await user.click(screen.getByRole("button", { name: "Outside" }));

    expect(getMainButton()).toHaveAttribute("aria-expanded", "false");
  });

  test("leaving the menu with Tab closes it", async () => {
    const { user } = renderDropdown();

    await user.click(getMainButton());
    // The last choice has the focus, so Tab goes to the button outside.
    await user.tab();

    expect(screen.getByRole("button", { name: "Outside" })).toHaveFocus();
    expect(getMainButton()).toHaveAttribute("aria-expanded", "false");
  });
});

// ------------------------------------------------------
// SEARCH BAR
// ------------------------------------------------------

describe("SearchBar", () => {
  // Remembers the text, like App does.
  function SearchBarWithState({ onChange, ...props }) {
    const [searchText, setSearchText] = useState("");
    return (
      <SearchBar
        {...props}
        searchText={searchText}
        onChange={(newText) => {
          setSearchText(newText);
          onChange(newText);
        }}
      />
    );
  }

  test("the user can type immediately", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SearchBarWithState onChange={onChange} onClose={vi.fn()} activeView="all" />);
    const input = screen.getByRole("textbox", { name: "Search tasks" });
    expect(input).toHaveFocus();

    await user.keyboard("milk");

    expect(input).toHaveValue("milk");
    expect(onChange).toHaveBeenLastCalledWith("milk");
  });

  test("says where it searches", () => {
    render(<SearchBarWithState onChange={vi.fn()} onClose={vi.fn()} activeView="noDate" />);

    expect(screen.getByPlaceholderText("Search in No date…")).toBeInTheDocument();
  });

  test("can be closed", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SearchBarWithState onChange={vi.fn()} onClose={onClose} activeView="all" />);

    await user.click(screen.getByRole("button", { name: "Close search" }));

    expect(onClose).toHaveBeenCalledOnce();
  });
});

// ------------------------------------------------------
// VIEW TOOLBAR
// ------------------------------------------------------

describe("ViewToolbar", () => {
  function renderToolbar(props) {
    const onSelectView = vi.fn();
    const onAddTask = vi.fn();
    render(
      <ViewToolbar
        activeView="all"
        onSelectView={onSelectView}
        groupCounts={{ tomorrow: 3, upcoming: 0, noDate: 1, overdue: 2 }}
        onAddTask={onAddTask}
        canAddTask={true}
        {...props}
      />
    );
    return { user: userEvent.setup(), onSelectView, onAddTask };
  }

  test.each([
    [/^All/, "all"],
    ["Today", "today"],
    ["Completed", "completed"],
  ])("the button %s selects its view", async (name, view) => {
    const { user, onSelectView } = renderToolbar();

    await user.click(screen.getByRole("button", { name }));

    expect(onSelectView).toHaveBeenCalledExactlyOnceWith(view);
  });

  test("marks only the active view", () => {
    renderToolbar({ activeView: "today" });

    expect(screen.getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "false");
  });

  test("the More menu shows how many tasks each group has", async () => {
    const { user, onSelectView } = renderToolbar();

    await user.click(screen.getByRole("button", { name: "More task groups" }));
    const tomorrow = screen.getByRole("button", { name: /^Tomorrow/ });
    expect(tomorrow).toHaveTextContent("3");

    await user.click(tomorrow);
    expect(onSelectView).toHaveBeenCalledExactlyOnceWith("tomorrow");
  });

  test("the More button says which group is showing", () => {
    renderToolbar({ activeView: "overdue" });

    expect(
      screen.getByRole("button", { name: "More task groups, showing Overdue" })
    ).toBeInTheDocument();
  });

  test("Add task works only when tasks can be added", async () => {
    const { user, onAddTask } = renderToolbar();
    await user.click(screen.getByRole("button", { name: "Add task" }));
    expect(onAddTask).toHaveBeenCalledOnce();
  });

  test("Add task is disabled while the tasks are not loaded", () => {
    renderToolbar({ canAddTask: false });

    expect(screen.getByRole("button", { name: "Add task" })).toBeDisabled();
  });
});
