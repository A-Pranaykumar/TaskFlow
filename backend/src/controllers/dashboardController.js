import prisma from "../config/prisma.js";
import { TaskStatus } from "../../generated/prisma/index.js";
import { getDueTodayCondition, getOverdueCondition } from "../utils/taskDateHelpers.js";

// GET /api/dashboard/stats
export async function getDashboardStats(req, res) {
  // Use one "now" for every count so all numbers describe the same moment.
  const now = new Date();

  // These counts don't depend on each other, so we run them at the same time
  // with Promise.all instead of waiting for each one in turn.
  const [
    totalTasks,
    completedTasks,
    pendingTasks,
    inProgressTasks,
    overdueTasks,
    todayTasks,
  ] = await Promise.all([
    prisma.task.count(),
    prisma.task.count({ where: { status: TaskStatus.COMPLETED } }),
    prisma.task.count({ where: { status: TaskStatus.PENDING } }),
    prisma.task.count({ where: { status: TaskStatus.IN_PROGRESS } }),
    prisma.task.count({ where: getOverdueCondition(now) }),
    prisma.task.count({ where: getDueTodayCondition(now) }),
  ]);

  // Avoid dividing by zero when there are no tasks yet.
  let completionPercentage = 0;
  if (totalTasks > 0) {
    completionPercentage = Math.round((completedTasks / totalTasks) * 100);
  }

  res.status(200).json({
    success: true,
    data: {
      totalTasks,
      completedTasks,
      pendingTasks,
      inProgressTasks,
      overdueTasks,
      todayTasks,
      completionPercentage,
    },
  });
}
