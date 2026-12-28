# TaskFlow features

This guide describes what a user can do in TaskFlow today, how each feature behaves, and where its code is. Ideas for later
are listed separately under [Not implemented yet](#not-implemented-yet).

All examples use Friday, 25 December 2026, 12:00 in India as "now".

## Contents

**Account**

- [Signing in and out](#signing-in-and-out)

**Working with tasks**

- [Creating a task](#creating-a-task)
- [Smart date recognition](#smart-date-recognition)
- [Due dates and times](#due-dates-and-times)
- [Date-only tasks and 23:59](#date-only-tasks-and-2359)
- [Editing a task](#editing-a-task)
- [Status, completing and reopening](#status-completing-and-reopening)
- [Undo](#undo)
- [Deleting a task](#deleting-a-task)
- [Priorities](#priorities)
- [Categories](#categories)
- [Subtasks](#subtasks)

**Finding tasks**

- [Groups](#groups)
- [Views](#views)
- [Collapsible groups](#collapsible-groups)
- [Search](#search)
- [Sorting and filtering](#sorting-and-filtering)
- [Today's progress](#todays-progress)
- [Scroll restoration](#scroll-restoration)

**Saving and errors**

- [Autosave and save indicators](#autosave-and-save-indicators)
- [Optimistic updates](#optimistic-updates)
- [Error recovery and retry](#error-recovery-and-retry)
- [Too many requests](#too-many-requests)
- [Loading and empty states](#loading-and-empty-states)

**Appearance and access**

- [Themes](#themes)
- [Responsive design](#responsive-design)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Accessibility](#accessibility)

**Limits**

- [Known limitations](#known-limitations)
- [Not implemented yet](#not-implemented-yet)

## Account

### Signing in and out

- The login page shows Google's own **Continue with Google** button. There is no password and no registration: the first login creates the
  account.
- Only personal Google accounts that end with `@gmail.com` are accepted. Company accounts get an explanation.
- Every user has a private list of tasks and categories. Nobody else sees them.
- A login lasts 30 days in the same browser, also after a reload.
- The round button in the top right corner shows the user's initials. Its menu contains the name, the email address and **Sign out**. If something
  is not saved yet or is still being sent, TaskFlow asks first.
- The login page also works when it was open for hours or in several tabs. After signing in in one tab, the others continue by themselves when
  you return to them. A tab that still shows another account stays on the login page and keeps its unsaved edits.
- Signing out in an old tab does not sign out another account that has signed in since then in another tab.
- When the login ends while the app is open, the login page appears. Unsaved edits are kept and saved after signing in again with the **same**
  account. With another account they are discarded.
- Tasks from before the login existed belong to nobody and are hidden until the project owner
  [assigns them](DATABASE.md#existing-records-without-an-owner).

**Source:** [AuthGate.jsx](../frontend/src/components/AuthGate.jsx), [LoginScreen.jsx](../frontend/src/components/LoginScreen.jsx),
[AppHeader.jsx](../frontend/src/components/AppHeader.jsx)

## Working with tasks

### Creating a task

**Purpose:** write down a task quickly.

**How to use it:** press **Add task** or the `N` key, type a name and press Enter.

**Behavior**

- Only a name is required. The window also offers Today, Tomorrow, and a date and time field.
- The window shows where the task will appear, for example "→ Tomorrow".
- In the Today or Tomorrow view, that day is suggested automatically.
- After saving, a message appears with **View** and **Undo**.
- Description, priority, category and subtasks are added later in the details.

**Validation:** the name needs 1 to 200 characters. An empty name shows "Give your task a name first." An unfinished
date shows "Please check the date."

**Edge cases**

- Pressing Enter twice creates only one task.
- "tomorrow" alone is refused, because no name is left after the date is recognised.
- Add task is disabled until the tasks are loaded.

**Errors:** the window keeps the text. The page also shows `"Call mum" was not added.` with **Edit again** and
**Discard**. The draft stays until the task is added or you press **Discard**, also when you open it again and close the window.
If the connection broke, the server had a problem or the answer could not be read, the task may have been added after all. The message then
says so, the list is loaded again, and adding the same task again needs a confirmation. Reloading the page loses the draft, so the browser warns you first.

**Source:** [AddTaskDialog.jsx](../frontend/src/components/AddTaskDialog.jsx), [App.jsx](../frontend/src/App.jsx)

### Smart date recognition

**Purpose:** type a date instead of picking it.

| You type | Name | Due |
| --- | --- | --- |
| `Call mum tomorrow 5pm` | Call mum | Tomorrow, 5:00 PM |
| `Buy milk today` | Buy milk | Today |
| `Call mum at 17:30` | Call mum | Today, 5:30 PM |
| `Read USA Today` | Read USA Today | None |
| `Read today's news` | Read today's news | None |
| `Today-based analysis` | Today-based analysis | None |
| `Meeting from 5pm to 6pm` | Meeting from 5pm to 6pm | None |
| `Meeting tomorrow 5pm to 6pm` | Meeting 5pm to 6pm | Tomorrow |
| `Buy 5 apples` | Buy 5 apples | None |

**Behavior**

- It understands the English words "today" and "tomorrow", and times such as `5pm`, `5:30 pm` and `17:30`.
- A time without a day means today. In the Tomorrow view, it means tomorrow.
- The recognised date appears as a button. Press it to remove the date and keep the words in the name. Typed dates are then ignored until you
  clear the field. The buttons and date fields still work.
- Removing a day that was not typed, such as the suggestion of the Today view, does not turn the recognition off.
- If a button and typed text disagree, the newest choice wins.

**Trade-offs.** The recognition uses simple text patterns. That makes it predictable, but not intelligent:

- Weekdays and dates such as "Friday" or "3 Jan" are not recognised.
- `Today` with a capital T after another capitalised word counts as part of a name. This protects "USA Today", but also means
  that "Call Mum Today" gets no date.
- Small linking words stay: `Finish report by tomorrow` becomes "Finish report by".
- When the text is unclear, it stays in the name and nothing is recognised. This applies to words that are part of a longer
  expression (`today's`, `same-today`), to time ranges, to several times, and to "today" and "tomorrow" together.
- `Meet at 3:30` means 03:30 at night. Type `3:30pm` for the afternoon.
- `Call mum 9am`, typed at noon, is due today at 9:00 and is therefore immediately overdue. The window shows "→ Overdue" before
  you save.

**Source:** [parseTaskText.js](../frontend/src/utils/parseTaskText.js),
[parseTaskText.test.js](../frontend/tests/utils/parseTaskText.test.js)

### Due dates and times

**Purpose:** say when a task must be finished. The date is optional, and so is the time.

**Behavior**

- All times are India time (`Asia/Kolkata`), whatever the time zone of the computer.
- Choosing a time without a date uses today.
- Removing the date also removes the time.
- Labels are short: "Today", "Tomorrow, 5:30 PM", "Monday" or "3 Jan 2027".

**Validation:** the UI accepts dates from 2000 to 2099. A half-typed year such as `0002` is not saved, and the real date
returns when you leave the field.

**Source:** [dateUtils.js](../frontend/src/utils/dateUtils.js), [TaskDetails.jsx](../frontend/src/components/TaskDetails.jsx)

### Date-only tasks and 23:59

The database stores one exact moment and has no "date only" option. A task without a time is therefore saved as **23:59 India
time** on that day, and the UI hides that time.

Consequences:

- A task due "today" stays in Today for almost the whole day. It can become overdue after 23:59:00, during the last minute
  before midnight.
- If you deliberately choose 23:59, the UI cannot tell the difference and shows no time.

### Editing a task

**Purpose:** change any detail of a task.

**How to use it:** press a task to open its details. There is no Save button.

| Field | Saved | Rules |
| --- | --- | --- |
| Name | 600 ms after typing | 1 to 200 characters, always one line |
| Description | 600 ms after typing | Up to 5,000 characters, may be empty |
| Due date and time | 600 ms after the change | See above |
| Status, priority, category | Immediately | A choice from a list |

**Edge cases**

- An empty name shows "A task needs a name." and is not saved. The old name returns when you leave the field,
  also when you erased it letter by letter. A half-erased name that was already saved is replaced by the full one.
- Line breaks in pasted names become spaces.
- Closing the details during the 600 ms does not lose the edit.
- When the list is loaded again while the details are open, fields without an unsaved edit show the newest version.

**Errors:** see [Error recovery and retry](#error-recovery-and-retry).

**Source:** [TaskDetails.jsx](../frontend/src/components/TaskDetails.jsx),
[useTaskData.js](../frontend/src/hooks/useTaskData.js)

### Status, completing and reopening

**Purpose:** show how far a task is.

```mermaid
stateDiagram-v2
    [*] --> PENDING: Add task
    PENDING --> IN_PROGRESS: Status list
    IN_PROGRESS --> PENDING: Status list
    PENDING --> COMPLETED: Checkbox, Complete, status list or Undo reopen
    IN_PROGRESS --> COMPLETED: Checkbox, Complete or status list
    COMPLETED --> PENDING: Checkbox, Reopen, status list or Undo completion
    COMPLETED --> IN_PROGRESS: Undo or status list
```

New tasks in the app start as pending. **Reopen** returns a completed task to pending. **Undo** after completion
restores the previous status, which can be pending or in progress. You can also choose **In progress** directly
from the status list.

"Overdue" is not a status. It is calculated from the due date.

**Behavior**

- The checkbox plays a short animation, and the task then moves to Completed.
- **Complete** in the details also closes the details. Choosing "Completed" from the status list keeps them open and shows
  no Undo message.
- The server stores the completion time and clears it when the task is reopened.

**Edge case:** a second click during the animation is ignored.

**Source:** [TaskRow.jsx](../frontend/src/components/TaskRow.jsx),
[taskController.js](../backend/src/controllers/taskController.js)

### Undo

| After | Undo does |
| --- | --- |
| Adding a task | Deletes the new task again |
| Completing a task | Restores the previous status, also "in progress" |
| Reopening a task | Completes it again |

The message with Undo disappears after 6.5 seconds. It stays while you point at it or while one of its buttons has the keyboard
focus. Only the newest message is shown.

**Limits:** there is no undo for deleting or for text edits. Reopening a task and undoing it creates a **new** completion time.

**Source:** [App.jsx](../frontend/src/App.jsx), [Notice.jsx](../frontend/src/components/Notice.jsx)

### Deleting a task

**Purpose:** remove a task for good.

**How to use it:** open the details, press **Delete** and confirm.

**Behavior:** the task and its subtasks are permanently deleted. Because this cannot be undone, the app asks first. The cursor
starts on Cancel, the safe choice. The dialog cannot be closed while deleting is in progress.

**Edge case:** if the task was already deleted in another tab, it simply disappears.

**Errors:** the dialog stays open with the reason, and the task stays in the list.

**Source:** [ConfirmDialog.jsx](../frontend/src/components/ConfirmDialog.jsx),
[useTaskData.js](../frontend/src/hooks/useTaskData.js)

### Priorities

**Purpose:** mark what matters most. The values are Urgent, High, Medium and Low.

Medium is the default and is not shown in the list, to keep it calm. The other values appear with a flag. The list can be sorted
by priority.

**Source:** [taskUtils.js](../frontend/src/utils/taskUtils.js)

### Categories

**Purpose:** group tasks under a label such as "Work". A task has at most one category.

**How to use it:** open a task. Choose a category from the list, press **+** to create one, or press the pencil to edit the
current one.

**Behavior**

- A new category is immediately used for the open task.
- There are ten ready-made colors and a free color picker.
- Renaming a category changes it on all its tasks.
- Deleting a category asks first. Its tasks stay, without a category. Other edits that are still waiting for these tasks are kept.

**Validation:** enter 1 to 50 characters. The app checks for duplicate names ignoring case.

**Edge case:** a category can only be edited through a task that uses it. There is no separate page for managing categories, so an
unused category must first be chosen for a task.

**Errors:** the form stays open with the text. If it was closed, the page shows the problem.

**Source:** [CategoryDialog.jsx](../frontend/src/components/CategoryDialog.jsx),
[categoryController.js](../backend/src/controllers/categoryController.js)

### Subtasks

**Purpose:** split a task into small steps.

**How to use it:** in the details, type a step and press Enter. Press its name to rename it.

**Behavior**

- The details and the list show the progress, for example "2/5".
- While renaming, Enter saves and Escape cancels.
- Completing all subtasks does not complete the task.
- Subtasks are deleted without a question and without undo.

**Validation:** 1 to 200 characters. Empty names are ignored.

**Errors:** a tick is put back when saving fails. New or changed text stays in its field. See the
[known technical limitation](ARCHITECTURE.md#known-technical-limitations) for two failed ticks in a row.

**Source:** [SubtaskList.jsx](../frontend/src/components/SubtaskList.jsx),
[subtaskController.js](../backend/src/controllers/subtaskController.js)

## Finding tasks

### Groups

Every task is in exactly one group. The first matching rule decides:

| Order | Rule | Group |
| --- | --- | --- |
| 1 | The task is completed | Completed |
| 2 | It has no due date | No date |
| 3 | The due moment has passed | Overdue |
| 4 | It is due today | Today |
| 5 | It is due tomorrow | Tomorrow |
| 6 | Everything else | Upcoming |

**Example:** at 12:00, a task due today at 9:00 is in Overdue, not in Today. The app checks the time every minute, so tasks move by
themselves while the page is open.

On the page, the groups appear as Overdue, Today, Tomorrow, Upcoming, No date and Completed. Empty groups are hidden.

**Source:** [taskGroups.js](../frontend/src/utils/taskGroups.js)

### Views

| View | Where | Shows |
| --- | --- | --- |
| All tasks | Toolbar | All groups |
| Today | Toolbar | Open tasks that are due later today |
| Completed | Toolbar | Completed tasks |
| Tomorrow, Upcoming, No date, Overdue | **More** menu, with counts | One group |

The Today view does not contain tasks that were due earlier today. They are in Overdue. The app always starts with All tasks,
because the last view is not remembered.

**Source:** [ViewToolbar.jsx](../frontend/src/components/ViewToolbar.jsx),
[TaskList.jsx](../frontend/src/components/TaskList.jsx)

### Collapsible groups

In All tasks, press a group heading to fold it. The choice is remembered in this browser. Completed starts folded. During a search
all groups start open, and folding is temporary. In a single view, the group is always open.

**Source:** [TaskGroup.jsx](../frontend/src/components/TaskGroup.jsx), [storage.js](../frontend/src/utils/storage.js)

### Search

**How to use it:** press the search button or `/`, and type. Escape closes the search.

**Behavior**

- Searches the name, description, category name and subtasks, ignoring upper and lower case.
- Searches only inside the current view.
- Works without a request, because all tasks are already in the browser.

**Edge cases:** the text must appear exactly as typed. Typing mistakes are not corrected. Closing the search returns to the
earlier scroll position.

**Source:** [SearchBar.jsx](../frontend/src/components/SearchBar.jsx),
[taskUtils.js](../frontend/src/utils/taskUtils.js)

### Sorting and filtering

The sort menu orders the tasks **inside each group**:

| Option | Order |
| --- | --- |
| Due time (default) | Earliest first, then newest |
| Priority | Urgent first, then earliest due time |
| Recently added | Newest first |

The choice is remembered in this browser.

**Filtering** in the UI means choosing a view and searching. There are no filter buttons for status, priority or category. The API
supports such filters, but the UI does not use them. See [API.md](API.md#get-apitasks).

**Source:** [AppHeader.jsx](../frontend/src/components/AppHeader.jsx),
[taskUtils.js](../frontend/src/utils/taskUtils.js)

### Today's progress

The banner shows the date and, for example, "2 of 5 done today" with a bar. It counts **every** task due today, including
completed ones and ones that are already late. The total can therefore be higher than the number in the Today view.

**Source:** [TodayBanner.jsx](../frontend/src/components/TodayBanner.jsx)

### Scroll restoration

Each view remembers its position until the page is reloaded. TaskFlow remembers the first visible task as well as the distance, so
the same task returns to the same place even if tasks above it were added or completed. Pressing the current view again jumps to the
top.

**Source:** [scrollMemory.js](../frontend/src/utils/scrollMemory.js)

## Saving and errors

### Autosave and save indicators

| Text in the details | Meaning |
| --- | --- |
| Saving… | An edit is waiting or on its way |
| Saved | The server confirmed it. Disappears after 2.5 seconds. |
| Not confirmed, with Retry | The server has not confirmed the edit. It is kept, and Retry sends the same values again. |
| Not saved | The server refused the edit, so it was undone |

The browser warns before you close the tab while an edit is not saved, while another change is still being sent, or while a new task that
could not be added is still on the page.

**Source:** [SaveIndicator.jsx](../frontend/src/components/SaveIndicator.jsx),
[useTaskData.js](../frontend/src/hooks/useTaskData.js)

### Optimistic updates

Edits to a task and ticks on a subtask appear immediately, before the server answers. Creating and deleting wait for the server.
[ARCHITECTURE.md](ARCHITECTURE.md#saving-edits-with-usetaskdata) explains how this works.

### Error recovery and retry

| Situation | What you see | Your edit |
| --- | --- | --- |
| No network on your device | "Some changes may not be saved yet." with Retry | Kept. It was not sent. |
| The connection breaks, a server error, no answer within 15 seconds, or an unreadable answer | The same message | Kept. The change may already be saved, so the list is loaded again. |
| Not signed in (401) or not allowed (403) | The same message with the reason | Kept. It is only sent again when you press Retry or edit the task. |
| The server refuses the edit | "A change couldn't be saved." with the reason | Undone |
| The chosen category was deleted on another device | "A change couldn't be saved." with "Category not found" | Only the category is undone. All other fields are saved. |
| A part of the page crashes | "Something went wrong" with a reload button | Saved tasks are safe |

For new tasks, subtasks, categories and deletions, the message says "was not" only when that is certain, and otherwise "may not have been".
TaskFlow never repeats a change by itself. It loads the list again, so you can check whether the change has arrived.

**Source:** [api.js](../frontend/src/api/api.js), [ErrorBoundary.jsx](../frontend/src/components/ErrorBoundary.jsx)

### Too many requests

After HTTP 429 the app asks you to wait. It pauses new API requests from the current tab.

- **Existing task edit** — After the wait, press **Retry** or edit the same task. The app combines pending changes.
- **New task** — Use **Edit again** to recover the title and date, then submit once. **Discard** removes the draft, and closing
  the window keeps it.
- **Subtask tick** — If the tick was undone, tick it again after the wait.

Keep the tab open. Reloading clears unsaved input, including failed creations.

Vercel has the 429 action enabled. Frontend tests simulate rate limiting. See [HTTP 429 recovery](ARCHITECTURE.md#http-429-recovery).

### Loading and empty states

- While loading, grey placeholder rows appear.
- If loading fails, the reason appears with **Try again**.
- Each empty view has its own message, such as "Nothing is overdue" or "No matching tasks".

**Source:** [TaskList.jsx](../frontend/src/components/TaskList.jsx),
[EmptyState.jsx](../frontend/src/components/EmptyState.jsx)

## Appearance and access

### Themes

Choose Light, Dark or System in the header. System is the default and follows the operating system, also when it changes. The choice
is remembered in this browser.

A small script applies the theme early to reduce flashes of the wrong color. If the browser blocks storage, the
theme still works, but is not remembered.

**Source:** [useTheme.js](../frontend/src/hooks/useTheme.js), [theme-init.js](../frontend/public/theme-init.js),
[index.css](../frontend/src/index.css)

### Responsive design

| Screen width | Main changes |
| --- | --- |
| Up to 800 px | Wider use of the page |
| Up to 700 px | Tighter toolbar |
| Up to 600 px | Windows become sheets at the bottom, Add task becomes a plus button, times move below the name |
| Up to 365 px | Smaller margins and labels |

On phones, open windows shrink when the on-screen keyboard appears.

**Source:** the CSS files in [components](../frontend/src/components), [Modal.jsx](../frontend/src/components/Modal.jsx)

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `N` | New task |
| `/` | Search |
| `Escape` | Close the menu, window or search |
| `Enter` | Save the current form |

`N` and `/` do nothing while you type in a field or while a window is open. Combinations such as `Ctrl+N` are left to the browser.

**Source:** [App.jsx](../frontend/src/App.jsx)

### Accessibility

Implemented:

- Windows use the browser's own `<dialog>`, which keeps the Tab key inside and returns the focus afterwards.
- Icon buttons, checkboxes and colors have names for screen readers.
- New messages and errors are announced.
- The keyboard focus is clearly visible, and moves to a neighbouring task when one is completed by keyboard.
- Movement is reduced when the operating system asks for it.
- Main controls are designed to be at least 44 px high.

**Not verified:** there is no evidence of a full accessibility audit, or of tests with real screen readers. No conformance level is
claimed.

## Known limitations

- Only personal Google accounts that end with `@gmail.com` can sign in.
- Every time is India time.
- Date-only tasks use 23:59, as explained [above](#date-only-tasks-and-2359).
- Tasks changed in another tab or device appear only after a reload.
- The app needs a connection. It keeps unsaved edits only until the page is reloaded.
- All tasks are loaded at once.
- The API supports a star flag, but the UI has no star button.

## Not implemented yet

These are **ideas**, not existing features:

| Idea | State |
| --- | --- |
| Deleting your own account, or signing out other devices | Not planned in the repository |
| Time zone per user | Mentioned in the code as a later change |
| Pagination | Known need for long lists |
| Final logo and banner artwork | Places are prepared in the code |
| Reminders, recurring tasks, attachments, sharing | Not planned in the repository |
