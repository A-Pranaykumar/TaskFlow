import { createElement } from "react";
import { render, screen, waitFor, waitForElementToBeRemoved } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../src/App.jsx";
import { mockApi } from "./mockApi.js";
import { TEST_USER } from "./testData.js";

// Answers for loading, changing and deleting the given tasks.
function createAnswers(tasks, categories) {
  const answers = { "GET /tasks": tasks, "GET /categories": categories };

  for (const task of tasks) {
    let savedTask = task;

    answers[`PATCH /tasks/${task.id}`] = (changes) => {
      savedTask = { ...savedTask, ...changes };
      if (changes.categoryId !== undefined) {
        savedTask.category = categories.find((item) => item.id === changes.categoryId) || null;
      }
      return savedTask;
    };
    answers[`DELETE /tasks/${task.id}`] = { id: task.id };
  }

  return answers;
}

// Returns a group of the task list, such as "Overdue", or null when it is not on the page.
// The banner is also a region called "Today", so we only look for real groups.
export function queryTaskGroup(name) {
  const regions = screen.queryAllByRole("region", { name });
  return regions.find((region) => region.classList.contains("task-group")) || null;
}

// The same, but waits until the group appears.
export function findTaskGroup(name) {
  return waitFor(() => {
    const group = queryTaskGroup(name);
    if (!group) {
      throw new Error(`There is no task group called "${name}" on the page.`);
    }
    return group;
  });
}

// Renders the whole app with a fake backend and waits until the tasks are loaded.
// "answers" adds or replaces single answers (see mockApi.js).
export async function renderApp({ tasks = [], categories = [], answers = {} } = {}) {
  mockApi({ ...createAnswers(tasks, categories), ...answers });

  const user = userEvent.setup();
  const { unmount } = render(createElement(App, { user: TEST_USER }));
  await waitForElementToBeRemoved(() => screen.queryByText("Loading tasks"));

  return { user, unmount };
}
