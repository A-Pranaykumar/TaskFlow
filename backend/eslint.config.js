import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";

export default defineConfig([
  // Generated files and local AI assistant skills are not our code.
  globalIgnores(["generated", "coverage", ".agents", ".claude", ".windsurf"]),
  {
    files: ["**/*.js"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
]);
