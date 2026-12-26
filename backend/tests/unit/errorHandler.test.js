import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { errorHandler, notFoundHandler } from "../../src/middleware/errorHandler.js";
import { makePrismaError } from "../helpers/testData.js";

// A small stand-in for the Express response object.
function makeResponse({ headersSent = false } = {}) {
  const response = { headersSent };
  // Express returns the response itself, so calls can be chained: res.status(404).json(...)
  response.status = vi.fn(() => response);
  response.json = vi.fn(() => response);
  return response;
}

beforeEach(() => {
  // Unexpected errors are logged. Keep the test output clean.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("notFoundHandler answers with 404", () => {
  const response = makeResponse();

  notFoundHandler({}, response);

  expect(response.status).toHaveBeenCalledWith(404);
  expect(response.json).toHaveBeenCalledWith({ success: false, message: "Route not found" });
});

describe("errorHandler", () => {
  test.each([
    ["invalid JSON", { type: "entity.parse.failed" }, 400, "Request body contains invalid JSON"],
    ["a body that is too large", { type: "entity.too.large" }, 413, "Request body is too large"],
    ["P2002 (duplicate)", makePrismaError("P2002"), 409, "A record with this value already exists"],
    ["P2025 (not found)", makePrismaError("P2025"), 404, "Record not found"],
    ["P2003 (missing relation)", makePrismaError("P2003"), 400, "A related record does not exist"],
  ])("turns %s into a friendly answer", (description, error, status, message) => {
    const response = makeResponse();

    errorHandler(error, {}, response, vi.fn());

    expect(response.status).toHaveBeenCalledWith(status);
    expect(response.json).toHaveBeenCalledWith({ success: false, message });
    expect(console.error).not.toHaveBeenCalled();
  });

  test.each([
    ["an unexpected error", new Error("password=secret")],
    ["an unknown Prisma error", makePrismaError("P9999")],
  ])("hides the details of %s and logs them on the server", (description, error) => {
    const response = makeResponse();

    errorHandler(error, {}, response, vi.fn());

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      message: "Something went wrong on the server",
    });
    expect(console.error).toHaveBeenCalledWith("Unexpected error:", error);
  });

  test("lets Express finish when an answer was already started", () => {
    const response = makeResponse({ headersSent: true });
    const next = vi.fn();
    const error = new Error("Too late");

    errorHandler(error, {}, response, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(response.status).not.toHaveBeenCalled();
  });
});
