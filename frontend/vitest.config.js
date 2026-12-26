import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Vitest uses this file instead of vite.config.js,
// so nothing here affects "npm run dev" or "npm run build".
export default defineConfig({
  plugins: [react()],

  // SAFETY: false means Vite never reads any .env file.
  envDir: false,

  test: {
    // jsdom is a simulated browser page.
    environment: "jsdom",
    include: ["tests/**/*.test.{js,jsx}"],

    // Runs before every test file.
    setupFiles: ["./tests/setup.js"],

    // Puts every mock back to its default before each test,
    // so one test can never influence the next one.
    mockReset: true,

    // SAFETY: a dummy address. Names ending in ".invalid" never exist on the internet.
    env: {
      VITE_API_URL: "http://taskflow-test.invalid/api",
      VITE_GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
    },

    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      reportsDirectory: "./coverage",
      include: ["src/**/*.{js,jsx}"],
      // main.jsx only starts the app.
      exclude: ["src/main.jsx"],
    },
  },
});
