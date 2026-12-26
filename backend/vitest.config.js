import { defineConfig } from "vitest/config";

export default defineConfig({
  // SAFETY: false means Vite never reads any .env file.
  envDir: false,

  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],

    // Runs before every test file. It replaces the real database with a fake one.
    setupFiles: ["./tests/setup.js"],

    // Puts every mock back to its default before each test,
    // so one test can never influence the next one.
    mockReset: true,

    // SAFETY: dummy values. Nothing is listening on port 1,
    // so even an accidental connection could never reach a real database.
    env: {
      DATABASE_URL: "postgresql://test:test@127.0.0.1:1/taskflow_test",
      CLIENT_URL: "http://localhost:5173",
      GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
    },

    server: {
      deps: {
        // The generated Prisma files use the older CommonJS format.
        // Let Node load them directly, just like it does in the real app.
        external: [/\/generated\/prisma\//],
      },
    },

    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      reportsDirectory: "./coverage",
      include: ["src/**/*.js"],
      exclude: [
        // Only starts the server.
        "src/server.js",
        // Always replaced by a mock in tests.
        "src/config/prisma.js",
      ],
    },
  },
});
