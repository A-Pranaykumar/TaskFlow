import { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  CircleCheckBig,
  Coffee,
  Folder,
  Inbox,
  PartyPopper,
  Plus,
  RotateCw,
  SearchX,
  Star,
} from "lucide-react";

import * as api from "./api/api.js";
import { useTheme } from "./hooks/useTheme.js";
import { useMediaQuery } from "./hooks/useMediaQuery.js";
import { readStorage, writeStorage, STORAGE_KEYS } from "./utils/storage.js";
import { addDaysToKey, buildDueDateIso, formatDateKey, getDateKey } from "./utils/dateUtils.js";
import {
  VIEW_TITLES,
  applyTaskChanges,
  buildTaskQueryParams,
  countOpenTasksByDate,
  getSidebarCounts,
  getTodayProgress,
  isTaskCompleted,
  isTaskDueOn,
} from "./utils/taskUtils.js";

import Logo from "./components/Logo.jsx";
import Sidebar from "./components/Sidebar.jsx";
import BottomNav from "./components/BottomNav.jsx";
import WorkspaceHeader from "./components/WorkspaceHeader.jsx";
import WeekStrip from "./components/WeekStrip.jsx";
import TaskToolbar from "./components/TaskToolbar.jsx";
import TaskList from "./components/TaskList.jsx";
import KanbanBoard from "./components/KanbanBoard.jsx";
import TaskDetails from "./components/TaskDetails.jsx";
import Modal from "./components/Modal.jsx";
import AddTaskDialog from "./components/AddTaskDialog.jsx";
import CategoryDialog from "./components/CategoryDialog.jsx";
import ConfirmDialog from "./components/ConfirmDialog.jsx";
import Toasts from "./components/Toasts.jsx";
import "./App.css";

// Phones get their own layout: bottom navigation, drawer and bottom sheets.
const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

// Each notification needs a unique id.
let nextToastId = 1;

function App() {
  // ======================================================
  // PREFERENCES AND LAYOUT
  // ======================================================
  const { themePreference, changeTheme } = useTheme();
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    const savedValue = readStorage(STORAGE_KEYS.sidebarCollapsed);
    if (savedValue === null) {
      // No saved choice yet: start collapsed on smaller laptop and tablet screens.
      return window.innerWidth < 1100;
    }
    return savedValue === "true";
  });
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [layoutMode, setLayoutMode] = useState(() => {
    return readStorage(STORAGE_KEYS.layoutMode) === "kanban" ? "kanban" : "list";
  });
  const [userName, setUserName] = useState(() => readStorage(STORAGE_KEYS.userName) || "");

  // The current time. It ticks every minute, so "today", greetings
  // and overdue labels stay correct if the app is left open.
  const [now, setNow] = useState(() => new Date());

  // ======================================================
  // WHAT THE USER IS LOOKING AT
  // ======================================================
  const [activeView, setActiveView] = useState("all");
  const [activeCategoryId, setActiveCategoryId] = useState(null);
  const [selectedDateKey, setSelectedDateKey] = useState(null);
  const [searchText, setSearchText] = useState("");
  const [debouncedSearchText, setDebouncedSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [sortOption, setSortOption] = useState("newest");

  // ======================================================
  // DATA FROM THE BACKEND
  // ======================================================
  // The task list on screen, plus the query and view it was loaded for.
  const [taskResult, setTaskResult] = useState({
    queryKey: null,
    viewKey: null,
    tasks: [],
    error: null,
  });
  // Every task (unfiltered), used for sidebar counts, the calendar and progress.
  const [allTasks, setAllTasks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [stats, setStats] = useState(null);
  const [summaryError, setSummaryError] = useState(null);
  // Increasing this number tells the effects below to load fresh data.
  const [refreshCounter, setRefreshCounter] = useState(0);

  // ======================================================
  // PANELS, DIALOGS AND NOTIFICATIONS
  // ======================================================
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [isAddTaskOpen, setIsAddTaskOpen] = useState(false);
  const [addTaskDefaults, setAddTaskDefaults] = useState(null);
  const [categoryDialog, setCategoryDialog] = useState({ isOpen: false, category: null });
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [toasts, setToasts] = useState([]);

  const searchInputRef = useRef(null);
  // Lets the keyboard shortcut call the newest version of openAddTask (defined below).
  const openAddTaskRef = useRef(null);

  // ======================================================
  // VALUES CALCULATED FROM STATE
  // ======================================================
  const taskQueryParams = buildTaskQueryParams({
    activeView,
    activeCategoryId,
    statusFilter,
    priorityFilter,
    searchText: debouncedSearchText,
    sortOption,
  });
  // A text version of the query, e.g. "view=today&sortBy=createdAt&order=desc".
  const taskQueryKey = new URLSearchParams(taskQueryParams).toString();

  // Which sidebar view is open, e.g. "today:" or "category:<id>".
  const viewKey = `${activeView}:${activeCategoryId || ""}`;

  // Waiting when the list on screen was loaded for a different query.
  const isWaitingForTasks = taskResult.queryKey !== taskQueryKey;
  // Switching views shows a skeleton. Changing search, filters or sorting
  // keeps the old list visible (slightly faded) so the screen doesn't jump while typing.
  const showTaskSkeleton = isWaitingForTasks && taskResult.viewKey !== viewKey;
  const isRefiningTasks = isWaitingForTasks && !showTaskSkeleton;

  // The weekly calendar filter runs here in the browser,
  // because the backend has no "due on this date" filter.
  let visibleTasks = taskResult.tasks;
  if (selectedDateKey) {
    visibleTasks = visibleTasks.filter((task) => isTaskDueOn(task, selectedDateKey));
  }

  const sidebarCounts = getSidebarCounts(allTasks, now);
  const todayProgress = getTodayProgress(allTasks, now);
  const openTaskCountsByDate = countOpenTasksByDate(allTasks);

  const activeCategory = categories.find((category) => category.id === activeCategoryId) || null;
  let viewTitle = VIEW_TITLES[activeView];
  if (activeView === "category") {
    viewTitle = activeCategory ? activeCategory.name : "Category";
  }

  const hasActiveFilters = searchText !== "" || statusFilter !== "" || priorityFilter !== "";
  const isAnyDialogOpen = isAddTaskOpen || categoryDialog.isOpen || confirmDialog !== null;

  // The open task comes from the full list, so the panel stays open
  // even if the task no longer matches the current filter.
  let selectedTask = null;
  if (selectedTaskId) {
    selectedTask =
      allTasks.find((task) => task.id === selectedTaskId) ||
      taskResult.tasks.find((task) => task.id === selectedTaskId) ||
      null;
  }

  // ======================================================
  // EFFECTS
  // ======================================================

  // Load the task list whenever the query changes or a refresh is requested.
  useEffect(() => {
    // If the user changes the view quickly, ignore answers for old queries.
    let isCancelled = false;

    api
      .fetchTasks(taskQueryKey)
      .then((tasks) => {
        if (!isCancelled) {
          setTaskResult({ queryKey: taskQueryKey, viewKey, tasks, error: null });
        }
      })
      .catch((error) => {
        if (!isCancelled) {
          setTaskResult({ queryKey: taskQueryKey, viewKey, tasks: [], error: error.message });
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [taskQueryKey, viewKey, refreshCounter]);

  // Load everything else: all tasks, categories and dashboard statistics.
  useEffect(() => {
    let isCancelled = false;

    Promise.all([api.fetchTasks(""), api.fetchCategories(), api.fetchDashboardStats()])
      .then(([everyTask, categoryList, dashboardStats]) => {
        if (!isCancelled) {
          setAllTasks(everyTask);
          setCategories(categoryList);
          setStats(dashboardStats);
          setSummaryError(null);
        }
      })
      .catch((error) => {
        if (!isCancelled) {
          setSummaryError(error.message);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [refreshCounter]);

  // Wait until the user stops typing for 300ms before searching,
  // instead of sending a request on every key press.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedSearchText(searchText.trim());
    }, 300);
    return () => window.clearTimeout(timeoutId);
  }, [searchText]);

  // Update the clock every minute.
  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(new Date()), 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  // Keep the ref pointing at the latest openAddTask after every render.
  useEffect(() => {
    openAddTaskRef.current = openAddTask;
  });

  // Keyboard shortcuts:
  //   N or Q        -> add a task
  //   / or Ctrl+K   -> search
  //   Escape        -> close the task panel
  useEffect(() => {
    function handleKeyDown(event) {
      const target = event.target;
      const isTyping =
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable;

      // Dialogs handle their own keys (for example Escape closes them).
      if (isAnyDialogOpen) {
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (searchInputRef.current) {
          searchInputRef.current.focus();
        }
        return;
      }

      if (isTyping || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        if (searchInputRef.current) {
          searchInputRef.current.focus();
        }
      } else if (event.key === "n" || event.key === "N" || event.key === "q" || event.key === "Q") {
        event.preventDefault();
        openAddTaskRef.current();
      } else if (event.key === "Escape") {
        setSelectedTaskId(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isAnyDialogOpen]);

  // ======================================================
  // SMALL HELPERS
  // ======================================================

  function refreshData() {
    setRefreshCounter((count) => count + 1);
  }

  function showToast(message, type = "info", action = null) {
    const id = nextToastId;
    nextToastId += 1;

    // Keep at most 3 notifications on screen.
    setToasts((currentToasts) => [...currentToasts.slice(-2), { id, message, type, action }]);

    // Toasts with a button (like "Undo") stay a little longer.
    const visibleTime = action ? 6000 : 3500;
    window.setTimeout(() => dismissToast(id), visibleTime);
  }

  function dismissToast(toastId) {
    setToasts((currentToasts) => currentToasts.filter((toast) => toast.id !== toastId));
  }

  function findTaskById(taskId) {
    return (
      allTasks.find((task) => task.id === taskId) ||
      taskResult.tasks.find((task) => task.id === taskId) ||
      null
    );
  }

  // Replaces one task in both lists on screen. makeUpdatedTask receives
  // the current task and returns the new version.
  function updateTaskInState(taskId, makeUpdatedTask) {
    function updateIfMatching(task) {
      if (task.id === taskId) {
        return makeUpdatedTask(task);
      }
      return task;
    }

    setTaskResult((current) => ({ ...current, tasks: current.tasks.map(updateIfMatching) }));
    setAllTasks((current) => current.map(updateIfMatching));
  }

  function removeTaskFromState(taskId) {
    function isOtherTask(task) {
      return task.id !== taskId;
    }

    setTaskResult((current) => ({ ...current, tasks: current.tasks.filter(isOtherTask) }));
    setAllTasks((current) => current.filter(isOtherTask));
  }

  function focusSearch() {
    setIsDrawerOpen(false);
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }

  function handleRetry() {
    // Clearing the saved query and view makes the skeleton show while we try again.
    setTaskResult((current) => ({ ...current, queryKey: null, viewKey: null }));
    refreshData();
  }

  // ======================================================
  // NAVIGATION AND FILTERS
  // ======================================================

  function handleSelectView(view, categoryId = null) {
    setActiveView(view);
    setActiveCategoryId(categoryId);
    setSelectedDateKey(null);
    setStatusFilter("");
    setIsDrawerOpen(false);
  }

  function handleClearFilters() {
    setSearchText("");
    setDebouncedSearchText("");
    setStatusFilter("");
    setPriorityFilter("");
    setSelectedDateKey(null);
  }

  function handleToggleSidebar() {
    const newValue = !isSidebarCollapsed;
    setIsSidebarCollapsed(newValue);
    writeStorage(STORAGE_KEYS.sidebarCollapsed, String(newValue));
  }

  function handleLayoutModeChange(newLayoutMode) {
    setLayoutMode(newLayoutMode);
    writeStorage(STORAGE_KEYS.layoutMode, newLayoutMode);
  }

  function handleChangeUserName(newName) {
    setUserName(newName);
    writeStorage(STORAGE_KEYS.userName, newName);
  }

  // ======================================================
  // TASKS
  // ======================================================

  // Opens the "Add task" dialog, pre-filled to match what the user is looking at.
  // For example, adding a task from "Today" gives it today's date.
  function openAddTask(statusForNewTask = "PENDING") {
    const todayKey = getDateKey(now);
    const defaults = {
      dueDate: null,
      categoryId: "",
      isStarred: false,
      status: statusForNewTask,
    };

    if (selectedDateKey) {
      defaults.dueDate = buildDueDateIso(selectedDateKey, "");
    } else if (activeView === "today") {
      defaults.dueDate = buildDueDateIso(todayKey, "");
    } else if (activeView === "upcoming") {
      defaults.dueDate = buildDueDateIso(addDaysToKey(todayKey, 1), "");
    }

    if (activeView === "category" && activeCategoryId) {
      defaults.categoryId = activeCategoryId;
    }
    if (activeView === "starred") {
      defaults.isStarred = true;
    }

    setAddTaskDefaults(defaults);
    setIsDrawerOpen(false);
    setIsAddTaskOpen(true);
  }

  // Called by the Add Task dialog. Errors are thrown back so the dialog can show them.
  async function handleCreateTask(taskData) {
    const newTask = await api.createTask(taskData);

    setAllTasks((current) => [newTask, ...current]);
    showToast("Task added", "success", {
      label: "Open",
      onClick: () => setSelectedTaskId(newTask.id),
    });
    refreshData();
  }

  // Saves changes to a task. The screen updates immediately (optimistic update);
  // if the server refuses, the old version is put back and an error is shown.
  // Returns true when the change was saved.
  async function saveTaskChanges(taskId, changes) {
    const previousTask = findTaskById(taskId);

    updateTaskInState(taskId, (task) => applyTaskChanges(task, changes, categories));

    try {
      const savedTask = await api.updateTask(taskId, changes);
      updateTaskInState(taskId, () => savedTask);
      refreshData();
      return true;
    } catch (error) {
      if (previousTask) {
        updateTaskInState(taskId, () => previousTask);
      }
      showToast(error.message, "error");
      return false;
    }
  }

  async function handleToggleComplete(task) {
    if (isTaskCompleted(task)) {
      await saveTaskChanges(task.id, { status: "PENDING" });
      return;
    }

    const previousStatus = task.status;
    const succeeded = await saveTaskChanges(task.id, { status: "COMPLETED" });
    if (succeeded) {
      showToast("Task completed", "success", {
        label: "Undo",
        onClick: () => saveTaskChanges(task.id, { status: previousStatus }),
      });
    }
  }

  function handleToggleStar(task) {
    saveTaskChanges(task.id, { isStarred: !task.isStarred });
  }

  function handleChangeStatus(task, newStatus) {
    saveTaskChanges(task.id, { status: newStatus });
  }

  function requestDeleteTask(task) {
    setConfirmDialog({
      title: "Delete this task?",
      message: `"${task.title}" and its subtasks will be permanently deleted.`,
      confirmLabel: "Delete task",
      onConfirm: async () => {
        try {
          await api.deleteTask(task.id);
          if (selectedTaskId === task.id) {
            setSelectedTaskId(null);
          }
          removeTaskFromState(task.id);
          showToast("Task deleted", "success");
          refreshData();
          return true;
        } catch (error) {
          showToast(error.message, "error");
          return false;
        }
      },
    });
  }

  // ======================================================
  // SUBTASKS
  // ======================================================

  async function handleCreateSubtask(taskId, title) {
    try {
      const newSubtask = await api.createSubtask(taskId, title);
      updateTaskInState(taskId, (task) => ({ ...task, subtasks: [...task.subtasks, newSubtask] }));
      refreshData();
      return true;
    } catch (error) {
      showToast(error.message, "error");
      return false;
    }
  }

  // Changes one subtask on screen.
  function updateSubtaskInState(taskId, subtaskId, changes) {
    updateTaskInState(taskId, (task) => ({
      ...task,
      subtasks: task.subtasks.map((subtask) => {
        if (subtask.id === subtaskId) {
          return { ...subtask, ...changes };
        }
        return subtask;
      }),
    }));
  }

  async function handleToggleSubtask(taskId, subtask) {
    const newValue = !subtask.isCompleted;
    // Tick the box straight away; undo it if saving fails.
    updateSubtaskInState(taskId, subtask.id, { isCompleted: newValue });

    try {
      await api.updateSubtask(subtask.id, { isCompleted: newValue });
      refreshData();
    } catch (error) {
      updateSubtaskInState(taskId, subtask.id, { isCompleted: subtask.isCompleted });
      showToast(error.message, "error");
    }
  }

  async function handleRenameSubtask(taskId, subtask, newTitle) {
    updateSubtaskInState(taskId, subtask.id, { title: newTitle });

    try {
      await api.updateSubtask(subtask.id, { title: newTitle });
    } catch (error) {
      updateSubtaskInState(taskId, subtask.id, { title: subtask.title });
      showToast(error.message, "error");
    }
  }

  async function handleDeleteSubtask(taskId, subtask) {
    try {
      await api.deleteSubtask(subtask.id);
      updateTaskInState(taskId, (task) => ({
        ...task,
        subtasks: task.subtasks.filter((item) => item.id !== subtask.id),
      }));
      refreshData();
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  // ======================================================
  // CATEGORIES
  // ======================================================

  function openCreateCategory() {
    setIsDrawerOpen(false);
    setCategoryDialog({ isOpen: true, category: null });
  }

  function openEditCategory(category) {
    setIsDrawerOpen(false);
    setCategoryDialog({ isOpen: true, category });
  }

  function closeCategoryDialog() {
    setCategoryDialog({ isOpen: false, category: categoryDialog.category });
  }

  // Called by the category dialog. Errors are thrown back so the dialog can show them.
  async function handleSaveCategory(categoryData) {
    if (categoryDialog.category) {
      await api.updateCategory(categoryDialog.category.id, categoryData);
      showToast("Category updated", "success");
    } else {
      await api.createCategory(categoryData);
      showToast("Category created", "success");
    }
    refreshData();
  }

  function requestDeleteCategory(category) {
    let taskMessage = "No tasks use this category.";
    if (category.taskCount === 1) {
      taskMessage = "1 task will stay, but without a category.";
    } else if (category.taskCount > 1) {
      taskMessage = `${category.taskCount} tasks will stay, but without a category.`;
    }

    setConfirmDialog({
      title: `Delete "${category.name}"?`,
      message: `${taskMessage} This can't be undone.`,
      confirmLabel: "Delete category",
      onConfirm: async () => {
        try {
          await api.deleteCategory(category.id);
          setCategoryDialog({ isOpen: false, category: null });
          if (activeView === "category" && activeCategoryId === category.id) {
            handleSelectView("all");
          }
          showToast("Category deleted", "success");
          refreshData();
          return true;
        } catch (error) {
          showToast(error.message, "error");
          return false;
        }
      },
    });
  }

  // ======================================================
  // RENDER
  // ======================================================

  const emptyState = getEmptyState({
    activeView,
    selectedDateKey,
    hasActiveFilters,
    onAddTask: () => openAddTask(),
    onClearFilters: handleClearFilters,
  });

  // The same props are used by the desktop sidebar and the mobile drawer.
  const sidebarProps = {
    activeView,
    activeCategoryId,
    counts: sidebarCounts,
    categories,
    onSelectView: handleSelectView,
    onAddTask: () => openAddTask(),
    onSearch: focusSearch,
    onCreateCategory: openCreateCategory,
    onEditCategory: openEditCategory,
    themePreference,
    onChangeTheme: changeTheme,
  };

  // The same props are used by the side panel and the mobile bottom sheet.
  function renderTaskDetails(task) {
    return (
      <TaskDetails
        key={task.id}
        task={task}
        categories={categories}
        now={now}
        onClose={() => setSelectedTaskId(null)}
        onSaveChanges={(changes) => saveTaskChanges(task.id, changes)}
        onDelete={() => requestDeleteTask(task)}
        onCreateSubtask={(title) => handleCreateSubtask(task.id, title)}
        onToggleSubtask={(subtask) => handleToggleSubtask(task.id, subtask)}
        onRenameSubtask={(subtask, title) => handleRenameSubtask(task.id, subtask, title)}
        onDeleteSubtask={(subtask) => handleDeleteSubtask(task.id, subtask)}
      />
    );
  }

  return (
    // reducedMotion="user" turns off movement animations for people
    // who ask for reduced motion in their operating system.
    <MotionConfig reducedMotion="user">
      <div className="app">
        {!isMobile && (
          <Sidebar
            variant="desktop"
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={handleToggleSidebar}
            {...sidebarProps}
          />
        )}

        <main className="workspace">
          <div className="workspace__inner">
            {isMobile && (
              <div className="workspace__brand">
                <Logo />
              </div>
            )}

            {summaryError && (
              <div className="workspace__banner" role="alert">
                <span>Some information couldn't be loaded. {summaryError}</span>
                <button type="button" className="button button--secondary button--small" onClick={refreshData}>
                  <RotateCw size={14} aria-hidden="true" />
                  Retry
                </button>
              </div>
            )}

            <WorkspaceHeader
              now={now}
              userName={userName}
              onChangeUserName={handleChangeUserName}
              todayProgress={todayProgress}
              stats={stats}
            />

            <WeekStrip
              now={now}
              selectedDateKey={selectedDateKey}
              onSelectDate={setSelectedDateKey}
              openTaskCountsByDate={openTaskCountsByDate}
            />

            <section
              className="workspace__tasks"
              aria-label="Tasks"
              aria-busy={isWaitingForTasks}
              data-refining={isRefiningTasks}
            >
              <TaskToolbar
                title={viewTitle}
                categoryColor={activeCategory ? activeCategory.color : null}
                taskCount={visibleTasks.length}
                isLoading={showTaskSkeleton}
                searchText={searchText}
                onSearchChange={setSearchText}
                searchInputRef={searchInputRef}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
                showStatusFilter={activeView !== "completed"}
                priorityFilter={priorityFilter}
                onPriorityFilterChange={setPriorityFilter}
                sortOption={sortOption}
                onSortOptionChange={setSortOption}
                layoutMode={layoutMode}
                onLayoutModeChange={handleLayoutModeChange}
                selectedDateKey={selectedDateKey}
                onClearDate={() => setSelectedDateKey(null)}
                hasActiveFilters={hasActiveFilters}
                onClearFilters={handleClearFilters}
                onAddTask={() => openAddTask()}
                isMobile={isMobile}
              />

              {layoutMode === "kanban" && (
                <KanbanBoard
                  tasks={visibleTasks}
                  isLoading={showTaskSkeleton}
                  error={taskResult.error}
                  onRetry={handleRetry}
                  now={now}
                  selectedTaskId={selectedTaskId}
                  onOpenTask={setSelectedTaskId}
                  onToggleComplete={handleToggleComplete}
                  onToggleStar={handleToggleStar}
                  onChangeStatus={handleChangeStatus}
                  onAddTaskWithStatus={openAddTask}
                />
              )}

              {layoutMode === "list" && (
                <TaskList
                  tasks={visibleTasks}
                  isLoading={showTaskSkeleton}
                  error={taskResult.error}
                  onRetry={handleRetry}
                  emptyState={emptyState}
                  groupCompleted={activeView !== "completed"}
                  now={now}
                  selectedTaskId={selectedTaskId}
                  onOpenTask={setSelectedTaskId}
                  onToggleComplete={handleToggleComplete}
                  onToggleStar={handleToggleStar}
                />
              )}
            </section>
          </div>
        </main>

        {/* ---------- Desktop and tablet: task details panel ---------- */}
        {!isMobile && (
          <AnimatePresence>
            {selectedTask && (
              <motion.div
                key="details-backdrop"
                className="details-backdrop"
                onClick={() => setSelectedTaskId(null)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              />
            )}
            {selectedTask && (
              <motion.aside
                key="details-panel"
                className="details-panel"
                aria-label="Task details"
                initial={{ x: 32, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 32, opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                {renderTaskDetails(selectedTask)}
              </motion.aside>
            )}
          </AnimatePresence>
        )}
      </div>

      {/* ---------- Phones: drawer, bottom bar, add button and editor sheet ---------- */}
      {isMobile && (
        <>
          <AnimatePresence>
            {isDrawerOpen && (
              <div className="drawer-layer" key="drawer">
                <motion.div
                  className="drawer-backdrop"
                  onClick={() => setIsDrawerOpen(false)}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                />
                <motion.div
                  className="drawer"
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={{ type: "spring", damping: 34, stiffness: 360 }}
                >
                  <Sidebar variant="drawer" onClose={() => setIsDrawerOpen(false)} {...sidebarProps} />
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          <BottomNav
            activeView={activeView}
            todayCount={sidebarCounts.today}
            onSelectView={handleSelectView}
            onOpenMenu={() => setIsDrawerOpen(true)}
          />

          <motion.button
            type="button"
            className="fab"
            onClick={() => openAddTask()}
            aria-label="Add task"
            whileTap={{ scale: 0.92 }}
          >
            <Plus size={24} strokeWidth={2.25} />
          </motion.button>

          <Modal
            isOpen={selectedTask !== null}
            onClose={() => setSelectedTaskId(null)}
            title="Edit task"
            isMobile
            size="tall"
            showHeader={false}
          >
            {selectedTask && renderTaskDetails(selectedTask)}
          </Modal>
        </>
      )}

      {/* ---------- Dialogs and notifications (all screen sizes) ---------- */}
      <AddTaskDialog
        isOpen={isAddTaskOpen}
        onClose={() => setIsAddTaskOpen(false)}
        onCreate={handleCreateTask}
        categories={categories}
        defaults={addTaskDefaults || { dueDate: null, categoryId: "", isStarred: false, status: "PENDING" }}
        now={now}
        isMobile={isMobile}
      />

      <CategoryDialog
        isOpen={categoryDialog.isOpen}
        category={categoryDialog.category}
        categories={categories}
        onClose={closeCategoryDialog}
        onSave={handleSaveCategory}
        onDelete={requestDeleteCategory}
        isMobile={isMobile}
      />

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} isMobile={isMobile} />

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </MotionConfig>
  );
}

// Picks the right empty message for the current view and filters.
function getEmptyState({ activeView, selectedDateKey, hasActiveFilters, onAddTask, onClearFilters }) {
  const addAction = { label: "Add task", onClick: onAddTask, icon: Plus };

  if (hasActiveFilters) {
    return {
      icon: SearchX,
      title: "No matching tasks",
      message: "Try a different search, or clear the filters to see everything.",
      action: { label: "Clear filters", onClick: onClearFilters },
    };
  }

  if (selectedDateKey) {
    return {
      icon: Calendar,
      title: `Nothing due on ${formatDateKey(selectedDateKey, "EEEE, d MMM")}`,
      message: "This day is free. Plan something for it?",
      action: { label: "Add task for this day", onClick: onAddTask, icon: Plus },
    };
  }

  if (activeView === "today") {
    return {
      icon: Coffee,
      title: "Nothing due today",
      message: "Enjoy the calm, or pick something to get ahead on.",
      action: addAction,
    };
  }
  if (activeView === "upcoming") {
    return {
      icon: CalendarRange,
      title: "No upcoming tasks",
      message: "Tasks due after today will appear here.",
      action: addAction,
    };
  }
  if (activeView === "starred") {
    return {
      icon: Star,
      title: "No starred tasks",
      message: "Star the tasks that matter most and they'll be collected here.",
    };
  }
  if (activeView === "overdue") {
    return {
      icon: PartyPopper,
      title: "You're all caught up",
      message: "No overdue tasks. Keep it up.",
      tone: "success",
    };
  }
  if (activeView === "completed") {
    return {
      icon: CircleCheckBig,
      title: "No completed tasks yet",
      message: "Finished tasks will show up here.",
    };
  }
  if (activeView === "category") {
    return {
      icon: Folder,
      title: "This category is empty",
      message: "Add a task to start filling it up.",
      action: addAction,
    };
  }

  return {
    icon: activeView === "all" ? Inbox : CalendarDays,
    title: "Your list is clear",
    message: "Add your first task and TaskFlow will keep it organised.",
    action: addAction,
  };
}

export default App;
