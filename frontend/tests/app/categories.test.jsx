// Managing categories from the task details, tested in the whole app.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { getRequestBodies } from "../helpers/mockApi.js";
import { renderApp } from "../helpers/renderApp.js";
import { makeCategory, makeTask } from "../helpers/testData.js";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00+05:30") });
});

afterEach(() => {
  vi.useRealTimers();
});

const work = makeCategory({ id: "work", name: "Work" });
const milk = makeTask({ title: "Buy milk" });
const milkInWork = { ...milk, categoryId: "work", category: work };

async function openDetails(user) {
  await user.click(screen.getByText("Buy milk"));
  return screen.getByRole("dialog", { name: "Task details" });
}

function getTaskGroup() {
  return screen.getByRole("region", { name: "No date" });
}

test("a new category is used for the open task immediately", async () => {
  const home = makeCategory({ id: "home", name: "Home" });
  const { user } = await renderApp({
    tasks: [milk],
    answers: {
      "POST /categories": home,
      "PATCH /tasks/task-1": (body) => ({ ...milk, ...body, category: home }),
    },
  });

  const details = await openDetails(user);
  await user.click(within(details).getByRole("button", { name: "New category" }));
  await user.keyboard("Home{Enter}");

  expect(await within(getTaskGroup()).findByText("Home")).toBeInTheDocument();
  expect(within(details).getByLabelText("Category")).toHaveValue("home");
  expect(getRequestBodies("POST /categories")).toEqual([{ name: "Home", color: "#1C7ED6" }]);
  expect(getRequestBodies("PATCH /tasks/task-1")).toEqual([{ categoryId: "home" }]);
});

test("choosing another category shows it in the list", async () => {
  const { user } = await renderApp({ tasks: [milk], categories: [work] });

  const details = await openDetails(user);
  await user.selectOptions(within(details).getByLabelText("Category"), "Work");

  expect(within(getTaskGroup()).getByText("Work")).toBeInTheDocument();
  await waitFor(() => {
    expect(getRequestBodies("PATCH /tasks/task-1")).toEqual([{ categoryId: "work" }]);
  });
});

test("renaming a category changes it everywhere", async () => {
  const { user } = await renderApp({
    tasks: [milkInWork],
    categories: [work],
    answers: { "PATCH /categories/work": (body) => ({ ...work, ...body }) },
  });

  const details = await openDetails(user);
  await user.click(within(details).getByRole("button", { name: "Edit category Work" }));
  const dialog = screen.getByRole("dialog", { name: "Edit category" });
  await user.clear(within(dialog).getByLabelText("Name"));
  await user.type(within(dialog).getByLabelText("Name"), "Office{Enter}");

  expect(await within(getTaskGroup()).findByText("Office")).toBeInTheDocument();
  expect(within(details).getByRole("option", { name: "Office" })).toBeInTheDocument();
});

test("deleting a category asks first and keeps the task", async () => {
  const { user } = await renderApp({
    tasks: [milkInWork],
    categories: [work],
    answers: { "DELETE /categories/work": { id: "work" } },
  });

  const details = await openDetails(user);
  await user.click(within(details).getByRole("button", { name: "Edit category Work" }));
  const dialog = screen.getByRole("dialog", { name: "Edit category" });
  await user.click(within(dialog).getByRole("button", { name: "Delete" }));

  const question = screen.getByRole("dialog", { name: 'Delete "Work"?' });
  expect(question).toHaveTextContent("1 task will stay in your list, but without a category.");
  await user.click(within(question).getByRole("button", { name: "Delete category" }));

  await waitFor(() => {
    expect(screen.queryByRole("dialog", { name: 'Delete "Work"?' })).not.toBeInTheDocument();
  });
  expect(within(details).getByLabelText("Category")).toHaveValue("");
  expect(within(getTaskGroup()).getByText("Buy milk")).toBeInTheDocument();
  expect(within(getTaskGroup()).queryByText("Work")).not.toBeInTheDocument();
});
