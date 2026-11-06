import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Real-PostgreSQL suites. Run `tests/pg/setup/up.sh` first, then `yarn test:pg`.
// The default `yarn test` never picks these up (they are *.pgtest.ts).
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LOCAL_PG_URL = "postgres://postgres:localtest@127.0.0.1:55432/qdot_race";

export default defineConfig({
  root: appRoot,
  test: {
    environment: "node",
    include: ["tests/pg/**/*.pgtest.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    env: { PG_TEST_DATABASE_URL: LOCAL_PG_URL, DATABASE_URL: LOCAL_PG_URL },
  },
  resolve: {
    alias: { "@": path.join(appRoot, "src") },
  },
});
