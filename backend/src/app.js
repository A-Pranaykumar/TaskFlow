// Load variables from .env into process.env.
// This must be the FIRST import, so the values exist before any other file
// (such as config/prisma.js) reads them.
import "dotenv/config";

import express from "express";
import cors from "cors";

import taskRoutes from "./routes/taskRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import subtaskRoutes from "./routes/subtaskRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import { checkHealth } from "./controllers/healthController.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

// This file only builds and configures the Express app.
// It does NOT start the server (that happens in server.js),
// so the app can also be imported by tests or by Vercel later.
const app = express();

// Don't advertise that the server runs Express.
app.disable("x-powered-by");

// Allow the Vite frontend to call this API from the browser.
// Vite runs on http://localhost:5173 by default. CLIENT_URL can override it.
const allowedOrigin = process.env.CLIENT_URL || "http://localhost:5173";
app.use(cors({ origin: allowedOrigin }));

// Read JSON request bodies into req.body (bodies larger than 100kb are rejected).
app.use(express.json({ limit: "100kb" }));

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

export default app;
