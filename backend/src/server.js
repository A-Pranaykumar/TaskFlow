import app from "./app.js";
import prisma from "./config/prisma.js";
import { settings } from "./config/settings.js";
import { startServer } from "./startServer.js";

startServer(app, {
  port: settings.port,
  disconnectDatabase: () => prisma.$disconnect(),
});
