import prisma from "../config/prisma.js";
import {
  isValidUuid,
  isValidHexColor,
  isPlainObject,
  findUnknownFields,
  checkRequiredText,
} from "../utils/validators.js";

// ------------------------------------------------------
// SETTINGS
// ------------------------------------------------------

const NAME_MAX_LENGTH = 50;

// The only fields a client may send when creating or updating a category.
const ALLOWED_CATEGORY_FIELDS = ["name", "color"];

// Ask Prisma to also count how many tasks each category has.
const CATEGORY_INCLUDE = {
  _count: {
    select: { tasks: true },
  },
};

// ------------------------------------------------------
// HELPERS
// ------------------------------------------------------

// Replaces Prisma's "_count" object with a simple "taskCount" number.
function formatCategory(category) {
  return {
    id: category.id,
    name: category.name,
    color: category.color,
    taskCount: category._count.tasks,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

function sendInvalidIdResponse(res) {
  return res.status(400).json({
    success: false,
    message: "Invalid category ID",
  });
}

function sendCategoryNotFoundResponse(res) {
  return res.status(404).json({
    success: false,
    message: "Category not found",
  });
}

function sendDuplicateNameResponse(res) {
  return res.status(409).json({
    success: false,
    message: "A category with this name already exists",
  });
}

// Names are compared in lower case, so "Work" and "work" count as duplicates.
// The database makes sure that every user has each name only once.
function getNameKey(name) {
  return name.toLowerCase();
}

// Looks for another category of this user with the same name.
// When updating, pass the category's own ID so it doesn't match itself.
async function findCategoryWithSameName(nameKey, userId, categoryIdToIgnore) {
  const where = { userId, nameKey };

  if (categoryIdToIgnore) {
    where.id = { not: categoryIdToIgnore };
  }

  return prisma.category.findFirst({ where });
}

// Checks the request body for creating (isCreating = true) or updating a category.
// Returns a list of error messages and the cleaned-up data to save.
function validateCategoryBody(body, isCreating) {
  const errors = [];
  const categoryData = {};

  if (!isPlainObject(body)) {
    errors.push("Request body must be a JSON object");
    return { errors, categoryData };
  }

  const unknownFields = findUnknownFields(body, ALLOWED_CATEGORY_FIELDS);
  if (unknownFields.length > 0) {
    errors.push(`Unknown fields: ${unknownFields.join(", ")}`);
  }

  if (!isCreating && Object.keys(body).length === 0) {
    errors.push("Provide at least one field to update");
  }

  // Name: required when creating, optional when updating.
  if (isCreating || body.name !== undefined) {
    const nameError = checkRequiredText(body.name, "name", NAME_MAX_LENGTH);
    if (nameError) {
      errors.push(nameError);
    } else {
      categoryData.name = body.name.trim();
      categoryData.nameKey = getNameKey(categoryData.name);
    }
  }

  // Color: optional. When creating without a color, the database default is used.
  if (body.color !== undefined) {
    if (isValidHexColor(body.color)) {
      // Store colors in one consistent format, for example "#6366F1".
      categoryData.color = body.color.toUpperCase();
    } else {
      errors.push('color must be a hex color like "#6366F1"');
    }
  }

  return { errors, categoryData };
}

// ------------------------------------------------------
// CONTROLLERS
// Every query contains "userId: req.user.id", so categories of other users are never found.
// ------------------------------------------------------

// GET /api/categories
export async function getCategories(req, res) {
  const categories = await prisma.category.findMany({
    where: { userId: req.user.id },
    orderBy: { name: "asc" },
    include: CATEGORY_INCLUDE,
  });

  res.status(200).json({
    success: true,
    count: categories.length,
    data: categories.map(formatCategory),
  });
}

// POST /api/categories
export async function createCategory(req, res) {
  const { errors, categoryData } = validateCategoryBody(req.body, true);
  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: "Validation failed", errors });
  }

  const duplicateCategory = await findCategoryWithSameName(categoryData.nameKey, req.user.id);
  if (duplicateCategory) {
    return sendDuplicateNameResponse(res);
  }

  const newCategory = await prisma.category.create({
    data: { ...categoryData, userId: req.user.id },
    include: CATEGORY_INCLUDE,
  });

  res.status(201).json({ success: true, data: formatCategory(newCategory) });
}

// PATCH /api/categories/:id
export async function updateCategory(req, res) {
  const categoryId = req.params.id;
  if (!isValidUuid(categoryId)) {
    return sendInvalidIdResponse(res);
  }

  const { errors, categoryData } = validateCategoryBody(req.body, false);
  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: "Validation failed", errors });
  }

  const where = { id: categoryId, userId: req.user.id };
  const existingCategory = await prisma.category.findUnique({ where });
  if (!existingCategory) {
    return sendCategoryNotFoundResponse(res);
  }

  if (categoryData.name !== undefined) {
    const duplicateCategory = await findCategoryWithSameName(
      categoryData.nameKey,
      req.user.id,
      categoryId
    );
    if (duplicateCategory) {
      return sendDuplicateNameResponse(res);
    }
  }

  const updatedCategory = await prisma.category.update({
    where,
    data: categoryData,
    include: CATEGORY_INCLUDE,
  });

  res.status(200).json({ success: true, data: formatCategory(updatedCategory) });
}

// DELETE /api/categories/:id
export async function deleteCategory(req, res) {
  const categoryId = req.params.id;
  if (!isValidUuid(categoryId)) {
    return sendInvalidIdResponse(res);
  }

  const where = { id: categoryId, userId: req.user.id };
  const existingCategory = await prisma.category.findUnique({
    where,
    include: CATEGORY_INCLUDE,
  });

  if (!existingCategory) {
    return sendCategoryNotFoundResponse(res);
  }

  // The tasks are NOT deleted. The database sets their categoryId to null
  // (onDelete: SetNull), so they simply become uncategorized.
  await prisma.category.delete({ where });

  res.status(200).json({
    success: true,
    message: "Category deleted. Its tasks are now uncategorized.",
    data: {
      id: categoryId,
      uncategorizedTaskCount: existingCategory._count.tasks,
    },
  });
}
