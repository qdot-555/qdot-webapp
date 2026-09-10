import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

function normalizeWinPath(p: string): string {
  return process.platform === "win32" && /^[a-z]:/.test(p)
    ? p[0].toUpperCase() + p.slice(1)
    : p;
}

const configDir = normalizeWinPath(path.dirname(fileURLToPath(import.meta.url)));
const cwd = normalizeWinPath(process.cwd());
if (cwd !== process.cwd()) {
  process.chdir(cwd);
}

export default defineConfig({
  root: configDir,
  test: {
    environment: "node",
    globals: true,
    // The UI tests drive real components through `userEvent`, which types a
    // character at a time and waits for React in between. A dozen of those files
    // running at once on a laptop takes longer than the 5s default allows, and a
    // suite that fails on how busy the machine is tells you nothing.
    testTimeout: 15_000,
    include: ["tests/**/*.test.ts"],
    setupFiles: ["./tests/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["src/lib/**/*.ts", "src/app/api/**/*.ts"],
    },
  },
  resolve: {
    alias: {
      "@": path.join(configDir, "src"),
    },
  },
});
