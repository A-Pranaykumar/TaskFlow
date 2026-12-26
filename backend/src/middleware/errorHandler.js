import { Prisma } from "../../generated/prisma/index.js";

// Runs when no route matched the request URL.
export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
}

// Central error handler.
// In Express 5, any error thrown inside an async controller ends up here automatically.
// Express recognises an error handler by its 4 parameters, so `next` must stay
// in the list even though we rarely use it.
export function errorHandler(error, req, res, next) {
  // If a response was already started, let Express close the connection.
  if (res.headersSent) {
    return next(error);
  }

  // The client sent a body that is not valid JSON.
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "Request body contains invalid JSON",
    });
  }

  // The client sent a body that is too big.
  if (error.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      message: "Request body is too large",
    });
  }

  // The address contains a broken code, for example "/api/tasks/%E0%A4%A".
  if (error instanceof URIError) {
    return res.status(400).json({
      success: false,
      message: "Request address is not valid",
    });
  }

  // Express marks other mistakes in a request with a status from 400 to 499,
  // for example a body in an unknown text encoding.
  // The original message can repeat parts of the request, so we don't send it.
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({
      success: false,
      message: "Request could not be read",
    });
  }

  // Known database errors from Prisma, turned into friendly messages.
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // Unique constraint failed (for example, a duplicate category name).
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "A record with this value already exists",
      });
    }

    // The record to update or delete does not exist (it may have just been deleted).
    if (error.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Record not found",
      });
    }

    // Foreign key failed (for example, a categoryId that does not exist).
    if (error.code === "P2003") {
      return res.status(400).json({
        success: false,
        message: "A related record does not exist",
      });
    }
  }

  // Anything else is unexpected. Log the full details on the server only,
  // and send the client a generic message so no internals or secrets leak.
  console.error("Unexpected error:", error);

  return res.status(500).json({
    success: false,
    message: "Something went wrong on the server",
  });
}
