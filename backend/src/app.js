import express from "express";
import cors from "cors";
import helmet from "helmet";

import { settings } from "./config/settings.js";
import taskRoutes from "./routes/taskRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import subtaskRoutes from "./routes/subtaskRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import { checkHealth } from "./controllers/healthController.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

// Far more than the longest allowed task needs, but too small to overload the server.
const MAX_BODY_SIZE = "100kb";

// This API only sends JSON, never web pages. So browsers may load nothing
// from its answers and may not show them inside another website.
const CONTENT_SECURITY_POLICY = {
  useDefaults: false,
  directives: {
    defaultSrc: ["'none'"],
    frameAncestors: ["'none'"],
  },
};

// This file only builds and configures the Express app.
// It does NOT start the server (that happens in server.js),
// so the app can also be imported by tests or by Vercel.
//
// allowedOrigins: the websites that may call this API from a browser.
export function createApp({ allowedOrigins }) {
  const app = express();

  // Don't advertise that the server runs Express.
  app.disable("x-powered-by");

  // Add security headers to every answer, including errors.
  app.use(helmet({ contentSecurityPolicy: CONTENT_SECURITY_POLICY }));

  // With one address, every answer simply names it, and the browser blocks all others.
  // With several addresses (or none), cors compares each request with the list.
  app.use(cors({ origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins }));

  // Read JSON request bodies into req.body. Larger bodies are rejected.
  app.use(express.json({ limit: MAX_BODY_SIZE }));

  // ------------------------------------------------------
  // ROUTES
  // ------------------------------------------------------

  app.get("/api/health", checkHealth);
  app.use("/api/tasks", taskRoutes);
  app.use("/api/categories", categoryRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use("/api", subtaskRoutes);

  // ------------------------------------------------------
  // ERROR HANDLING (must come after all routes)
  // ------------------------------------------------------

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp(settings);
