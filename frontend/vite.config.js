import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Google's sign-in button needs to know the page's address. On http://localhost it only
    // works with this setting. The published website uses the headers in vercel.json instead.
    headers: { "Referrer-Policy": "no-referrer-when-downgrade" },
  },
});
