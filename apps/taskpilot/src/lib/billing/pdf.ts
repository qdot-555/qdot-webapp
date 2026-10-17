/**
 * A document's PDF, printed by headless Chrome from the app's own print page,
 * so the file is the sheet as the app draws it: A4 or A5 from the template's
 * @page rule, backgrounds kept, and text that stays text.
 */

import { existsSync } from "node:fs";
import puppeteer, { type Browser } from "puppeteer-core";
import { getAppBaseUrl } from "@/lib/invitation-tokens";
import { WORKSPACE_HEADER_NAME } from "@/lib/workspace-middleware";

/** Chrome or Edge on a developer's machine; CHROME_EXECUTABLE_PATH names another. */
const LOCAL_BROWSERS = [
  process.env.CHROME_EXECUTABLE_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

export class PdfUnavailableError extends Error {}

async function launch(): Promise<Browser> {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const chromium = (await import("@sparticuz/chromium")).default;
    return puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
  }
  const executablePath = LOCAL_BROWSERS.find((p): p is string => !!p && existsSync(p));
  if (!executablePath) {
    throw new PdfUnavailableError("No Chrome or Edge was found to make the PDF. Set CHROME_EXECUTABLE_PATH.");
  }
  return puppeteer.launch({ executablePath, headless: true });
}

export interface PdfRequest {
  /** The print page's path and query, from the app's root. */
  path: string;
  /** The caller's cookies, so the page loads as them. */
  cookies: { name: string; value: string }[];
  /** The workspace the caller's request resolved to, so the page reads the same one. */
  workspaceId: string;
}

export async function renderPdf({ path, cookies, workspaceId }: PdfRequest): Promise<Uint8Array> {
  // The configured app URL, never the request's Host header: the browser
  // carries the caller's session, so it only ever opens this app.
  const base = new URL(getAppBaseUrl());
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await browser.setCookie(
      ...cookies.map((c) => ({ name: c.name, value: c.value, domain: base.hostname, path: "/", secure: base.protocol === "https:" }))
    );
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    await page.setExtraHTTPHeaders({
      [WORKSPACE_HEADER_NAME]: workspaceId,
      ...(bypass ? { "x-vercel-protection-bypass": bypass } : {}),
    });

    const response = await page.goto(new URL(path, base).toString(), { waitUntil: "load", timeout: 30_000 });
    if (!response?.ok()) throw new Error(`The print page answered ${response?.status() ?? "nothing"}.`);
    await page.waitForSelector("#billing-print-root .billing-sheet", { timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await browser.close();
  }
}
