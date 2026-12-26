import { Router } from "express";
import { getDashboardStats } from "../controllers/dashboardController.js";

// Mounted at /api/dashboard in app.js.
const router = Router();

router.get("/stats", getDashboardStats);

export default router;
