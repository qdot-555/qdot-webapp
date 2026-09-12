#!/usr/bin/env node
/**
 * Fails if any app page.tsx lacks an ancestor loading.tsx.
 * Allowlist: pure redirect stubs that never render UI.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, "../src/app");

/** Relative POSIX paths from src/app — redirect-only stubs. */
const ALLOWLIST = new Set([
  "page.tsx", // root redirect
  "dashboard/workload/page.tsx",
  "settings/(organization)/workload/page.tsx",
  "settings/(organization)/team-reports/page.tsx",
  "board/[boardId]/workflow/page.tsx",
]);

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (entry.name === "page.tsx") acc.push(full);
  }
  return acc;
}

function hasAncestorLoading(pageFile) {
  let dir = path.dirname(pageFile);
  while (true) {
    if (fs.existsSync(path.join(dir, "loading.tsx"))) return true;
    if (path.resolve(dir) === path.resolve(APP_DIR)) break;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return false;
}

function toRel(file) {
  return path.relative(APP_DIR, file).split(path.sep).join("/");
}

const pages = walk(APP_DIR);
const missing = [];

for (const page of pages) {
  const rel = toRel(page);
  if (ALLOWLIST.has(rel)) continue;
  if (!hasAncestorLoading(page)) missing.push(rel);
}

if (missing.length) {
  console.error("Missing loading.tsx ancestor for:");
  for (const m of missing) console.error(`  - ${m}`);
  process.exit(1);
}

console.log(`check-route-loaders: ok (${pages.length} pages scanned)`);
