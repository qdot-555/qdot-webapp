#!/usr/bin/env node
/**
 * Sync environment variables from local files to Vercel + Supabase.
 *
 * Sources:
 *   - apps/taskpilot/.env.local  → Vercel (production, preview, development)
 *   - supabase/.env              → Supabase Edge Function secrets
 *
 * Prerequisites:
 *   - vercel login  (or VERCEL_TOKEN)
 *   - supabase login (or SUPABASE_ACCESS_TOKEN)
 *
 * Usage:
 *   node scripts/sync-deployment-env.mjs
 *   node scripts/sync-deployment-env.mjs --dry-run
 */

import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const VERCEL_ENV_FILE = resolve(ROOT, "apps/taskpilot/.env.local");
const SUPABASE_ENV_FILE = resolve(ROOT, "supabase/.env");
const PROJECT_REF = "pdfgxanvedbsslgrtoas";

const VERCEL_TARGETS = ["production", "preview", "development"];
const DRY_RUN = process.argv.includes("--dry-run");

/** Keys that must not be pushed to Vercel (local-only). */
const VERCEL_SKIP = new Set(["DEV_MODE"]);

/** Keys only for Supabase Edge Functions (not the Next.js app on Vercel). */
const SUPABASE_ONLY = new Set([
  "MSG91_SENDER",
  "MSG91_TEMPLATE_ID",
  "SEND_SMS_HOOK_SECRET",
]);

/** Vercel: also skip duplicate non-public Supabase keys if NEXT_PUBLIC_* is set. */
const VERCEL_DEDUPE_SERVER_SUPABASE = true;

function parseEnvFile(path) {
  if (!existsSync(path)) {
    return {};
  }
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function run(cmd, args, opts = {}) {
  if (DRY_RUN) {
    console.log(`[dry-run] ${cmd} ${args.join(" ")}`);
    return { status: 0 };
  }
  const result = spawnSync(cmd, args, {
    stdio: "inherit",
    shell: process.platform === "win32",
    cwd: opts.cwd ?? ROOT,
    env: { ...process.env, ...opts.env },
  });
  return result;
}

function syncSupabaseSecrets(env) {
  const keys = Object.keys(env).filter((k) => env[k]?.length > 0);
  if (keys.length === 0) {
    console.log("No Supabase secrets to sync (supabase/.env empty or missing).");
    return true;
  }

  console.log(`\n=== Supabase secrets (${PROJECT_REF}) ===`);
  console.log(`Keys: ${keys.join(", ")}`);

  // Batch via env-file when supported
  const result = run(
    "npx",
    [
      "supabase",
      "secrets",
      "set",
      "--env-file",
      SUPABASE_ENV_FILE,
      "--project-ref",
      PROJECT_REF,
    ],
    { cwd: ROOT }
  );

  if (result.status === 0) return true;

  // Fallback: one-by-one
  console.log("Batch set failed; trying individual secrets...");
  for (const key of keys) {
    const r = run("npx", [
      "supabase",
      "secrets",
      "set",
      `${key}=${env[key]}`,
      "--project-ref",
      PROJECT_REF,
    ]);
    if (r.status !== 0) return false;
  }
  return true;
}

function filterVercelEnv(all) {
  const filtered = { ...all };
  for (const key of VERCEL_SKIP) delete filtered[key];
  for (const key of SUPABASE_ONLY) delete filtered[key];

  if (VERCEL_DEDUPE_SERVER_SUPABASE) {
    if (filtered.NEXT_PUBLIC_SUPABASE_URL) delete filtered.SUPABASE_URL;
    if (filtered.NEXT_PUBLIC_SUPABASE_ANON_KEY) delete filtered.SUPABASE_ANON_KEY;
  }

  return Object.fromEntries(
    Object.entries(filtered).filter(([, v]) => v != null && String(v).length > 0)
  );
}

function syncVercelEnv(env) {
  const keys = Object.keys(env);
  if (keys.length === 0) {
    console.log("No Vercel env vars to sync.");
    return true;
  }

  console.log(`\n=== Vercel env (${keys.length} keys × ${VERCEL_TARGETS.length} targets) ===`);

  for (const key of keys) {
    const value = env[key];
    for (const target of VERCEL_TARGETS) {
      console.log(`  ${key} → ${target}`);
      if (DRY_RUN) continue;

      // Remove existing var if present (ignore errors)
      run("npx", ["vercel", "env", "rm", key, target, "--yes"], {
        cwd: resolve(ROOT, "apps/taskpilot"),
      });

      const add = spawnSync(
        "npx",
        ["vercel", "env", "add", key, target],
        {
          input: value,
          encoding: "utf8",
          shell: process.platform === "win32",
          cwd: resolve(ROOT, "apps/taskpilot"),
        }
      );
      if (add.status !== 0) {
        console.error(`Failed to set Vercel env ${key} (${target})`);
        return false;
      }
    }
  }
  return true;
}

function main() {
  console.log(DRY_RUN ? "DRY RUN — no changes will be made\n" : "Syncing deployment environment…\n");

  const vercelEnv = filterVercelEnv(parseEnvFile(VERCEL_ENV_FILE));
  const supabaseEnv = parseEnvFile(SUPABASE_ENV_FILE);

  if (!existsSync(VERCEL_ENV_FILE)) {
    console.warn(`Missing ${VERCEL_ENV_FILE}`);
  }
  if (!existsSync(SUPABASE_ENV_FILE)) {
    console.warn(`Missing ${SUPABASE_ENV_FILE} (create from supabase/.env.example)`);
  }

  const supabaseOk = syncSupabaseSecrets(supabaseEnv);
  const vercelOk = syncVercelEnv(vercelEnv);

  if (!supabaseOk || !vercelOk) {
    console.error(
      "\nSync failed. Ensure you are logged in:\n" +
        "  npx supabase login\n" +
        "  npx vercel login\n" +
        "Or set SUPABASE_ACCESS_TOKEN / VERCEL_TOKEN in your shell."
    );
    process.exit(1);
  }

  console.log("\nDone.");
}

main();
