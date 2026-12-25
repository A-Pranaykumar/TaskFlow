import { Router } from "express";
import {
  getSubtasksForTask,
  createSubtask,
  updateSubtask,
  deleteSubtask,
} from "../controllers/subtaskController.js";

// Mounted at /api in app.js.
// Subtask URLs start in two different places, so the full paths are written here:
// - listing and creating happen "inside" a task:  /api/tasks/:taskId/subtasks
// - editing and deleting use the subtask's own ID: /api/subtasks/:id
const router = Router();

router.get("/tasks/:taskId/subtasks", getSubtasksForTask);
router.post("/tasks/:taskId/subtasks", createSubtask);
router.patch("/subtasks/:id", updateSubtask);
router.delete("/subtasks/:id", deleteSubtask);

export default router;
