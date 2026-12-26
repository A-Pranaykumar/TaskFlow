import prisma from "../config/prisma.js";
import {
  isValidUuid,
  isPlainObject,
  findUnknownFields,
  checkRequiredText,
} from "../utils/validators.js";

// ------------------------------------------------------
// SETTINGS
// ------------------------------------------------------

const TITLE_MAX_LENGTH = 200;

// The only fields a client may send. The parent task comes from the URL, not the body.
const ALLOWED_SUBTASK_FIELDS = ["title", "isCompleted"];

// ------------------------------------------------------
// HELPERS
// ------------------------------------------------------

function sendSubtaskNotFoundResponse(res) {
  return res.status(404).json({
    success: false,
    message: "Subtask not found",
  });
}

// A task of another user counts as missing.
async function taskExists(taskId, userId) {
  const task = await prisma.task.findUnique({
    where: { id: taskId, userId },
    select: { id: true },
  });

  return task !== null;
}

// A subtask has no owner of its own. It belongs to the owner of its task.
function getOwnSubtaskWhere(subtaskId, userId) {
  return { id: subtaskId, task: { userId } };
}

// Checks the request body for creating (isCreating = true) or updating a subtask.
// Returns a list of error messages and the cleaned-up data to save.
function validateSubtaskBody(body, isCreating) {
  const errors = [];
  const subtaskData = {};

  if (!isPlainObject(body)) {
    errors.push("Request body must be a JSON object");
    return { errors, subtaskData };
  }

  const unknownFields = findUnknownFields(body, ALLOWED_SUBTASK_FIELDS);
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
      subtaskData.title = body.title.trim();
    }
  }

  if (body.isCompleted !== undefined) {
    if (typeof body.isCompleted === "boolean") {
      subtaskData.isCompleted = body.isCompleted;
    } else {
      errors.push("isCompleted must be true or false");
    }
  }

  return { errors, subtaskData };
}

// ------------------------------------------------------
// CONTROLLERS
// ------------------------------------------------------

// GET /api/tasks/:taskId/subtasks
export async function getSubtasksForTask(req, res) {
  const taskId = req.params.taskId;
  if (!isValidUuid(taskId)) {
    return res.status(400).json({ success: false, message: "Invalid task ID" });
  }

  if (!(await taskExists(taskId, req.user.id))) {
    return res.status(404).json({ success: false, message: "Task not found" });
  }

  const subtasks = await prisma.subtask.findMany({
    where: { taskId },
    orderBy: { createdAt: "asc" },
  });

  res.status(200).json({
    success: true,
    count: subtasks.length,
    data: subtasks,
  });
}

// POST /api/tasks/:taskId/subtasks
export async function createSubtask(req, res) {
  const taskId = req.params.taskId;
  if (!isValidUuid(taskId)) {
    return res.status(400).json({ success: false, message: "Invalid task ID" });
  }

  const { errors, subtaskData } = validateSubtaskBody(req.body, true);
  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: "Validation failed", errors });
  }

  if (!(await taskExists(taskId, req.user.id))) {
    return res.status(404).json({ success: false, message: "Task not found" });
  }

  const newSubtask = await prisma.subtask.create({
    data: {
      ...subtaskData,
      taskId,
    },
  });

  res.status(201).json({ success: true, data: newSubtask });
}

// PATCH /api/subtasks/:id
// Used both for renaming a subtask and for ticking/unticking it.
export async function updateSubtask(req, res) {
  const subtaskId = req.params.id;
  if (!isValidUuid(subtaskId)) {
    return res.status(400).json({ success: false, message: "Invalid subtask ID" });
  }

  const { errors, subtaskData } = validateSubtaskBody(req.body, false);
  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: "Validation failed", errors });
  }

  const where = getOwnSubtaskWhere(subtaskId, req.user.id);
  const existingSubtask = await prisma.subtask.findUnique({ where });
  if (!existingSubtask) {
    return sendSubtaskNotFoundResponse(res);
  }

  const updatedSubtask = await prisma.subtask.update({ where, data: subtaskData });

  res.status(200).json({ success: true, data: updatedSubtask });
}

// DELETE /api/subtasks/:id
export async function deleteSubtask(req, res) {
  const subtaskId = req.params.id;
  if (!isValidUuid(subtaskId)) {
    return res.status(400).json({ success: false, message: "Invalid subtask ID" });
  }

  const where = getOwnSubtaskWhere(subtaskId, req.user.id);
  const existingSubtask = await prisma.subtask.findUnique({ where, select: { id: true } });

  if (!existingSubtask) {
    return sendSubtaskNotFoundResponse(res);
  }

  await prisma.subtask.delete({ where });

  res.status(200).json({
    success: true,
    message: "Subtask deleted",
    data: { id: subtaskId },
  });
}
