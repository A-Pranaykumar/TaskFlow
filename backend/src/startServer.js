import { createServer } from "node:http";

// When stopping, wait at most this long for running requests (in milliseconds).
const SHUTDOWN_LIMIT = 10000;

// Starts the standalone server and makes sure it also stops properly.
// Vercel does not use this file. It runs the app from app.js directly.
export function startServer(app, { port, disconnectDatabase }) {
  const server = createServer(app);
  let isStopping = false;

  // For example: another program already uses the port.
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${port} is already in use. Stop the other program or change PORT.`);
    } else {
      console.error("The server could not start:", error.message);
    }
    // Tells the terminal or hosting platform that something went wrong.
    process.exitCode = 1;
  });

  server.listen(port, () => {
    console.log(`TaskFlow API running on http://localhost:${server.address().port}`);
  });

  // Finishes running requests first and then closes the database connections.
  async function stopServer() {
    if (isStopping) {
      return;
    }
    isStopping = true;
    console.log("Stopping the server...");

    const forceStop = setTimeout(() => {
      console.error("Stopping took too long, so the server was closed.");
      process.exit(1);
    }, SHUTDOWN_LIMIT);

    // New requests are refused from now on.
    await new Promise((resolve) => server.close(resolve));
    try {
      await disconnectDatabase();
    } catch {
      console.error("The database connections could not be closed properly.");
      process.exitCode = 1;
    }
    clearTimeout(forceStop);
  }

  // Ctrl+C sends SIGINT. Hosting platforms send SIGTERM.
  // "once" means that pressing Ctrl+C a second time stops the server immediately.
  process.once("SIGINT", stopServer);
  process.once("SIGTERM", stopServer);

  return server;
}
