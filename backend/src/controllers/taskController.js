import prisma from "../config/prisma.js";
import { TaskStatus, TaskPriority } from "../../generated/prisma/index.js";
import {
  isValidUuid,
  isPlainObject,
  findUnknownFields,
  checkNullCharacters,
  checkRequiredText,
  parseDateTime,
} from "../utils/validators.js";
import {
  getTodayRangeInKolkata,
  getDueTodayCondition,
  getOverdueCondition,
  isSupportedDueDate,
  isTaskOverdue,
} from "../utils/taskDateHelpers.js";

// ------------------------------------------------------
// SETTINGS
// ------------------------------------------------------

const TITLE_MAX_LENGTH = 200;
const DESCRIPTION_MAX_LENGTH = 5000;
const SEARCH_MAX_LENGTH = 200;

const TASK_STATUSES = Object.values(TaskStatus); // ["PENDING", "IN_PROGRESS", "COMPLETED"]
const TASK_PRIORITIES = Object.values(TaskPriority); // ["LOW", "MEDIUM", "HIGH", "URGENT"]

// The only fields a client may send when creating or updating a task.
// completedAt, createdAt and updatedAt are managed by the server.
const ALLOWED_TASK_FIELDS = [
  "title",
  "description",
  "status",
  "priority",
  "isStarred",
  "dueDate",
  "categoryId",
];

// The only query parameters GET /api/tasks understands.
const ALLOWED_QUERY_PARAMS = [
  "search",
  "status",
  "priority",
  "categoryId",
  "view",
  "sortBy",
  "order",
];
const ALLOWED_VIEWS = ["today", "upcoming", "overdue", "starred"];
const ALLOWED_SORT_FIELDS = ["createdAt", "dueDate", "priority"];
const ALLOWED_SORT_ORDERS = ["asc", "desc"];

// Every task response includes its category and its subtasks.
const TASK_INCLUDE = {
  category: {
    select: { id: true, name: true, color: true },
  },
  subtasks: {
    orderBy: { createdAt: "asc" },
  },
};

// ------------------------------------------------------
// HELPERS
// ------------------------------------------------------

// Adds the calculated "isOverdue" flag to a task before sending it to the client.
function formatTask(task) {
  return {
    ...task,
    isOverdue: isTaskOverdue(task),
  };
}

function sendInvalidIdResponse(res) {
  return res.status(400).json({
    success: false,
    message: "Invalid task ID",
  });
}

function sendTaskNotFoundResponse(res) {
  return res.status(404).json({
    success: false,
    message: "Task not found",
  });
}

// A category of another user counts as missing, so nobody can use it or find out about it.
async function categoryExists(categoryId, userId) {
  const category = await prisma.category.findUnique({
    where: { id: categoryId, userId },
    select: { id: true },
  });

  return category !== null;
}

// Checks the request body for creating (isCreating = true) or updating a task.
// Returns a list of error messages and the cleaned-up data to save.
function validateTaskBody(body, isCreating) {
  const errors = [];
  const taskData = {};

  if (!isPlainObject(body)) {
    errors.push("Request body must be a JSON object");
    return { errors, taskData };
  }

  const unknownFields = findUnknownFields(body, ALLOWED_TASK_FIELDS);
  if (unknownFields.length > 0) {
    errors.push(`Unknown fields: ${unknownFields.join(", ")}`);
  }

  if (!isCreating && Object.keys(body).length === 0) {
    errors.push("Provide at least one field to update");
  }

  // Title: required when creating, optional when updating.
  if (isCreating || body.title !== undefined) {
    const titleError = checkRequiredText(body.title, "title", TITLE_MAX_LENGTH);
    if (titleError) {
      errors.push(titleError);
    } else {
      taskData.title = body.title.trim();
    }
  }

  // Description: optional. Sending null or an empty string removes it.
  if (body.description !== undefined) {
    if (body.description === null) {
      taskData.description = null;
    } else if (typeof body.description !== "string") {
      errors.push("description must be a string or null");
    } else if (body.description.trim().length > DESCRIPTION_MAX_LENGTH) {
      errors.push(`description must be ${DESCRIPTION_MAX_LENGTH} characters or fewer`);
    } else if (checkNullCharacters(body.description, "description")) {
      errors.push(checkNullCharacters(body.description, "description"));
    } else {
      const trimmedDescription = body.description.trim();
      taskData.description = trimmedDescription === "" ? null : trimmedDescription;
    }
  }

  if (body.status !== undefined) {
    if (TASK_STATUSES.includes(body.status)) {
      taskData.status = body.status;
    } else {
      errors.push(`status must be one of: ${TASK_STATUSES.join(", ")}`);
    }
  }

  if (body.priority !== undefined) {
    if (TASK_PRIORITIES.includes(body.priority)) {
      taskData.priority = body.priority;
    } else {
      errors.push(`priority must be one of: ${TASK_PRIORITIES.join(", ")}`);
    }
  }

  if (body.isStarred !== undefined) {
    if (typeof body.isStarred === "boolean") {
      taskData.isStarred = body.isStarred;
    } else {
      errors.push("isStarred must be true or false");
    }
  }

  // Due date: an ISO date-time with timezone, or null to remove it.
  if (body.dueDate !== undefined) {
    if (body.dueDate === null) {
      taskData.dueDate = null;
    } else {
      const dueDate = parseDateTime(body.dueDate);
      if (!dueDate) {
        errors.push(
          'dueDate must be an ISO date-time with timezone, for example "2026-12-25T10:30:00.000Z", or null'
        );
      } else if (!isSupportedDueDate(dueDate)) {
        errors.push("dueDate must be between 2000-01-01 and 2099-12-31 (India time)");
      } else {
        taskData.dueDate = dueDate;
      }
    }
  }

  // Category: a category ID, or null to remove the task from its category.
  if (body.categoryId !== undefined) {
    if (body.categoryId === null) {
      taskData.categoryId = null;
    } else if (isValidUuid(body.categoryId)) {
      taskData.categoryId = body.categoryId;
    } else {
      errors.push("categoryId must be a valid ID or null");
    }
  }

  return { errors, taskData };
}

// Checks the query parameters of GET /api/tasks.
// Returns a list of error messages (empty when everything is valid).
function validateTaskQuery(query) {
  const errors = [];

  const unknownParams = findUnknownFields(query, ALLOWED_QUERY_PARAMS);
  if (unknownParams.length > 0) {
    errors.push(`Unknown query parameters: ${unknownParams.join(", ")}`);
  }

  // Each parameter must appear once. "?status=PENDING&status=COMPLETED" is not allowed.
  for (const [paramName, paramValue] of Object.entries(query)) {
    if (typeof paramValue !== "string") {
      errors.push(`${paramName} must be provided only once`);
    }
  }

  // Stop here: the checks below expect every value to be a single string.
  if (errors.length > 0) {
    return errors;
  }

  if (query.search !== undefined && query.search.length > SEARCH_MAX_LENGTH) {
    errors.push(`search must be ${SEARCH_MAX_LENGTH} characters or fewer`);
  }

  const searchError = checkNullCharacters(query.search || "", "search");
  if (searchError) {
    errors.push(searchError);
  }

  if (query.status !== undefined && !TASK_STATUSES.includes(query.status)) {
    errors.push(`status must be one of: ${TASK_STATUSES.join(", ")}`);
  }

  if (query.priority !== undefined && !TASK_PRIORITIES.includes(query.priority)) {
    errors.push(`priority must be one of: ${TASK_PRIORITIES.join(", ")}`);
  }

  // "none" is a special value that means "tasks without a category".
  if (
    query.categoryId !== undefined &&
    query.categoryId !== "none" &&
    !isValidUuid(query.categoryId)
  ) {
    errors.push('categoryId must be a valid ID or "none"');
  }

  if (query.view !== undefined && !ALLOWED_VIEWS.includes(query.view)) {
    errors.push(`view must be one of: ${ALLOWED_VIEWS.join(", ")}`);
  }

  if (query.sortBy !== undefined && !ALLOWED_SORT_FIELDS.includes(query.sortBy)) {
    errors.push(`sortBy must be one of: ${ALLOWED_SORT_FIELDS.join(", ")}`);
  }

  if (query.order !== undefined && !ALLOWED_SORT_ORDERS.includes(query.order)) {
    errors.push("order must be asc or desc");
  }

  return errors;
}

// Turns a "view" name into a Prisma condition.
function buildViewCondition(view) {
  const now = new Date();

  if (view === "today") {
    return getDueTodayCondition(now);
  }

  if (view === "upcoming") {
    // Due any time after today ends (India time).
    const { startOfTomorrow } = getTodayRangeInKolkata(now);
    return { dueDate: { gte: startOfTomorrow } };
  }

  if (view === "overdue") {
    return getOverdueCondition(now);
  }

  // The only remaining view is "starred".
  return { isStarred: true };
}

// Builds the Prisma "where" object from the (already validated) query parameters.
// Each filter is added to a list, and a task must match ALL of them.
// The owner is always part of it, so a filter can never show tasks of another user.
function buildTaskWhere(query, userId) {
  const conditions = [];

  if (query.search !== undefined && query.search.trim() !== "") {
    const searchText = query.search.trim();

    // Match the text in the title OR the description, ignoring upper/lower case.
    conditions.push({
      OR: [
        { title: { contains: searchText, mode: "insensitive" } },
        { description: { contains: searchText, mode: "insensitive" } },
      ],
    });
  }

  if (query.status !== undefined) {
    conditions.push({ status: query.status });
  }

  if (query.priority !== undefined) {
    conditions.push({ priority: query.priority });
  }

  if (query.categoryId === "none") {
    conditions.push({ categoryId: null });
  } else if (query.categoryId !== undefined) {
    conditions.push({ categoryId: query.categoryId });
  }

  if (query.view !== undefined) {
    conditions.push(buildViewCondition(query.view));
  }

  return { userId, AND: conditions };
}

// Builds the Prisma "orderBy" list from the (already validated) query parameters.
function buildTaskOrderBy(query) {
  const sortBy = query.sortBy || "createdAt";

  // If no order is given, use the most useful default for each field:
  // newest first, soonest due date first, most urgent priority first.
  let order = query.order;
  if (order === undefined) {
    if (sortBy === "dueDate") {
      order = "asc";
    } else {
      order = "desc";
    }
  }

  if (sortBy === "dueDate") {
    // Tasks without a due date go to the end of the list.
    // When two tasks share the same due date, the newest one comes first.
    return [{ dueDate: { sort: order, nulls: "last" } }, { createdAt: "desc" }];
  }

  if (sortBy === "priority") {
    // PostgreSQL sorts enums in the order they are declared in the schema:
    // LOW < MEDIUM < HIGH < URGENT. So "desc" puts URGENT first.
    return [{ priority: order }, { createdAt: "desc" }];
  }

  return [{ createdAt: order }];
}

// ------------------------------------------------------
// CONTROLLERS
// Every query contains "userId: req.user.id". A task of another user is therefore
// never found, and the answer is the same as for a task that doesn't exist.
// ------------------------------------------------------

// GET /api/tasks
export async function getTasks(req, res) {
  const errors = validateTaskQuery(req.query);
  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: "Invalid query parameters", errors });
  }

  const tasks = await prisma.task.findMany({
    where: buildTaskWhere(req.query, req.user.id),
    orderBy: buildTaskOrderBy(req.query),
    include: TASK_INCLUDE,
  });

  res.status(200).json({
    success: true,
    count: tasks.length,
    data: tasks.map(formatTask),
  });
}

// GET /api/tasks/:id
export async function getTaskById(req, res) {
  const taskId = req.params.id;
  if (!isValidUuid(taskId)) {
    return sendInvalidIdResponse(res);
  }

  const task = await prisma.task.findUnique({
    where: { id: taskId, userId: req.user.id },
    include: TASK_INCLUDE,
  });

  if (!task) {
    return sendTaskNotFoundResponse(res);
  }

  res.status(200).json({ success: true, data: formatTask(task) });
}

// POST /api/tasks
export async function createTask(req, res) {
  const { errors, taskData } = validateTaskBody(req.body, true);
  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: "Validation failed", errors });
  }

  if (taskData.categoryId && !(await categoryExists(taskData.categoryId, req.user.id))) {
    return res.status(400).json({ success: false, message: "Category not found" });
  }

  // The owner always comes from the session, never from the request.
  taskData.userId = req.user.id;

  // A task created as already COMPLETED gets its completion time right away.
  if (taskData.status === TaskStatus.COMPLETED) {
    taskData.completedAt = new Date();
  }

  const newTask = await prisma.task.create({
    data: taskData,
    include: TASK_INCLUDE,
  });

  res.status(201).json({ success: true, data: formatTask(newTask) });
}

// PATCH /api/tasks/:id
// Handles every kind of change: editing text, completing, reopening, starring,
// changing priority, setting/removing the due date, and assigning/removing a category.
export async function updateTask(req, res) {
  const taskId = req.params.id;
  if (!isValidUuid(taskId)) {
    return sendInvalidIdResponse(res);
  }

  const { errors, taskData } = validateTaskBody(req.body, false);
  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: "Validation failed", errors });
  }

  const existingTask = await prisma.task.findUnique({
    where: { id: taskId, userId: req.user.id },
  });
  if (!existingTask) {
    return sendTaskNotFoundResponse(res);
  }

  if (taskData.categoryId && !(await categoryExists(taskData.categoryId, req.user.id))) {
    return res.status(400).json({ success: false, message: "Category not found" });
  }

  // Keep completedAt in step with the status:
  // - COMPLETED        -> the completion time (completing it again keeps the first time)
  // - any other status -> no completion time
  // Both are always saved together. Another request may have changed the task since we
  // read it above, so we can't leave completedAt out when the status looks unchanged.
  if (taskData.status === TaskStatus.COMPLETED) {
    const wasCompleted = existingTask.status === TaskStatus.COMPLETED;
    taskData.completedAt = (wasCompleted && existingTask.completedAt) || new Date();
  } else if (taskData.status !== undefined) {
    taskData.completedAt = null;
  }

  const updatedTask = await prisma.task.update({
    where: { id: taskId, userId: req.user.id },
    data: taskData,
    include: TASK_INCLUDE,
  });

  res.status(200).json({ success: true, data: formatTask(updatedTask) });
}

// DELETE /api/tasks/:id
export async function deleteTask(req, res) {
  const taskId = req.params.id;
  if (!isValidUuid(taskId)) {
    return sendInvalidIdResponse(res);
  }

  const existingTask = await prisma.task.findUnique({
    where: { id: taskId, userId: req.user.id },
    select: { id: true },
  });

  if (!existingTask) {
    return sendTaskNotFoundResponse(res);
  }

  // The database deletes this task's subtasks automatically (onDelete: Cascade).
  await prisma.task.delete({ where: { id: taskId, userId: req.user.id } });

  res.status(200).json({
    success: true,
    message: "Task deleted",
    data: { id: taskId },
  });
}
