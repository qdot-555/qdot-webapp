import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../apps/taskpilot");
const normalizedRoot =
  process.platform === "win32" && /^[a-z]:/.test(appRoot)
    ? appRoot[0].toUpperCase() + appRoot.slice(1)
    : appRoot;

const args = process.argv.slice(2);
const vitestArgs = args.includes("--watch")
  ? args.filter((a) => a !== "--watch")
  : args.includes("--coverage")
    ? ["run", "--coverage", ...args.filter((a) => a !== "--coverage")]
    : ["run", ...args];

const result = spawnSync(
  process.execPath,
  [path.join(normalizedRoot, "../../node_modules/vitest/vitest.mjs"), ...vitestArgs],
  {
    cwd: normalizedRoot,
    stdio: "inherit",
    env: process.env,
    shell: false,
  }
);

process.exit(result.status ?? 1);
