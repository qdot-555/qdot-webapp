#!/usr/bin/env node
/**
 * Patches shadcn MCP in the local npx cache (used by `npx shadcn@latest mcp`).
 * Run after `npx` cache clears or shadcn upgrades. Reload Cursor MCP servers after.
 */
import { readdir, readFile, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

const NPX_ROOT = join(
  process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"),
  "npm-cache",
  "_npx"
)

const BROKEN_ADD_CMD =
  'u.push(`\n  Add command: \\`${p(`add ${c.addCommandArgument}`)}\\``),u.join(" ")}),o='

const FIXED_ADD_CMD =
  'u.push(`\n  Add command: \\`${await p(`add ${c.addCommandArgument}`)}\\``),u.join(" ")})),o='

const BROKEN_DOUBLE_COMMA = "})),,o="
const FIXED_DOUBLE_COMMA = "})),o="

const IMPORT_HELPER =
  'function R(e){try{const t=require("node:fs"),r=require("node:path"),n=process.cwd(),s=[];let o=n;for(;;){s.push(r.join(o,"components.json"));try{for(const i of t.readdirSync(r.join(o,"apps"),{withFileTypes:true}))i.isDirectory()&&s.push(r.join(o,"apps",i.name,"components.json"));for(const i of t.readdirSync(r.join(o,"packages"),{withFileTypes:true}))i.isDirectory()&&s.push(r.join(o,"packages",i.name,"components.json"))}catch{}const i=r.dirname(o);if(i===o)break;o=i}for(const c of s)if(t.existsSync(c)){const l=JSON.parse(t.readFileSync(c,"utf8")).aliases;if(l){let a=e;return l.ui&&(a=a.replace(/@\\/registry\\/[^"\'/]+\\/ui\\//g,l.ui+"/")),l.lib&&(a=a.replace(/@\\/registry\\/[^"\'/]+\\/lib\\//g,l.lib+"/")),l.components&&(a=a.replace(/@\\/registry\\/[^"\'/]+\\/components\\//g,l.components+"/")),l.hooks&&(a=a.replace(/@\\/registry\\/[^"\'/]+\\/hooks\\//g,l.hooks+"/")),a}}return e}catch{return e}}'

const LEGACY_IMPORT_HELPER = /function R\(e\)\{try\{[^]*?\}catch\{return e\}\}/

async function findMcpChunks(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const files = []
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await findMcpChunks(path)))
      continue
    }
    if (entry.name === "chunk-ZUN7SVYE.js") {
      files.push(path)
    }
  }
  return files
}

function applyPatches(source) {
  let next = source
  let changed = false

  if (next.includes(BROKEN_DOUBLE_COMMA)) {
    next = next.replaceAll(BROKEN_DOUBLE_COMMA, FIXED_DOUBLE_COMMA)
    changed = true
  }

  if (next.includes(BROKEN_ADD_CMD)) {
    next = next.replace(BROKEN_ADD_CMD, FIXED_ADD_CMD)
    next = next.replace(
      "function y(n,t){let{query:r,registries:i}=t||{},s=n.items.map(c=>{",
      "async function y(n,t){let{query:r,registries:i}=t||{},s=await Promise.all(n.items.map(async c=>{"
    )
    next = next.replaceAll("text:y(i,", "text:await y(i,")
    changed = true
  }

  if (next.includes("init_project")) {
    next = next.replaceAll("init_project", "npx shadcn@latest init")
    changed = true
  }

  if (LEGACY_IMPORT_HELPER.test(next)) {
    next = next.replace(LEGACY_IMPORT_HELPER, IMPORT_HELPER)
    changed = true
  }

  const brokenExamplePush = 'o.push(m.content),o.push("```")'
  const fixedExamplePush = 'o.push(R(m.content)),o.push("```")'

  if (!next.includes(IMPORT_HELPER.slice(0, 30))) {
    if (next.includes(brokenExamplePush)) {
      next = next.replace(
        "function b(n,t){let r=n.map(s=>{",
        `${IMPORT_HELPER}function b(n,t){let r=n.map(s=>{`
      )
      next = next.replace(brokenExamplePush, fixedExamplePush)
      changed = true
    }
  } else if (
    next.includes(brokenExamplePush) &&
    !next.includes(fixedExamplePush)
  ) {
    next = next.replace(brokenExamplePush, fixedExamplePush)
    changed = true
  }

  return { next, changed }
}

async function main() {
  const chunks = await findMcpChunks(NPX_ROOT)
  if (chunks.length === 0) {
    console.error("No shadcn MCP chunks found. Run: npx shadcn@latest mcp (once) then retry.")
    process.exit(1)
  }

  let patched = 0
  for (const file of chunks) {
    const source = await readFile(file, "utf8")
    const { next, changed } = applyPatches(source)
    if (changed) {
      await writeFile(file, next, "utf8")
      patched++
      console.log("Patched:", file)
    }
  }

  if (patched === 0) {
    console.log("No patches needed (already patched or shadcn version changed).")
  } else {
    console.log(`Patched ${patched} file(s). Reload Cursor MCP servers (Settings → MCP).`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
