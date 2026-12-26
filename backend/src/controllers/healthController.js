import prisma from "../config/prisma.js";

// GET /api/health
// Confirms the server is running AND can reach the database.
export async function checkHealth(req, res) {
  try {
    // The smallest possible query: it only proves the database answers.
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      status: "ok",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    // Log the real reason on the server, but never send it to the client,
    // because database errors can contain hostnames or connection details.
    console.error("Health check failed:", error);

    res.status(503).json({
      success: false,
      status: "error",
      database: "disconnected",
      timestamp: new Date().toISOString(),
    });
  }
}
