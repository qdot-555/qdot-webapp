/**
 * A document's PDF, printed by headless Chrome from the app's own print page,
 * so the file is the sheet as the app draws it: A4 or A5 from the template's
 * @page rule, backgrounds kept, and text that stays text.
 */

import { existsSync } from "node:fs";
import puppeteer, { type Browser } from "puppeteer-core";
import { getAppBaseUrl } from "@/lib/invitation-tokens";
import { WORKSPACE_HEADER_NAME } from "@/lib/workspace-middleware";
import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import type { LookupFunction } from "node:net";
import http from "node:http";
import https from "node:https";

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

let sharedBrowser: Browser | null = null;
let sharedBrowserPromise: Promise<Browser> | null = null;

async function getSharedBrowser(): Promise<Browser> {
  if (sharedBrowser && sharedBrowser.connected) {
    return sharedBrowser;
  }
  if (!sharedBrowserPromise) {
    sharedBrowserPromise = launch()
      .then((b) => {
        sharedBrowser = b;
        b.once("disconnected", () => {
          sharedBrowser = null;
          sharedBrowserPromise = null;
        });
        return b;
      })
      .catch((err) => {
        sharedBrowser = null;
        sharedBrowserPromise = null;
        throw err;
      });
  }
  return sharedBrowserPromise;
}

/**
 * An http or https URL on a named host: not localhost, an IP address or an
 * internal name. The first check on a saved logo URL; `publicAddress` then
 * checks where the name really points.
 *
 * http is allowed because the page shows such a logo on screen, and the
 * protocol makes no difference to which network a request can reach.
 */
export function isPublicWebUrl(url: URL): boolean {
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  // "localhost." is localhost: a trailing dot is the same name, fully qualified.
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host.includes(".") || /(?:^|\.)(?:localhost|local|internal)$/.test(host)) return false;
  // IPv4 literals, and IPv6 ones, which URL keeps in brackets.
  return !/^\d+(\.\d+){3}$/.test(host) && !host.startsWith("[");
}

/**
 * An address inside a private network, the machine itself, link-local (cloud
 * metadata lives at 169.254.169.254), carrier-grade NAT, or reserved space.
 */
export function isPrivateAddress(ip: string): boolean {
  const v4 = /^(?:::(?:ffff:)?)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i.exec(ip);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  // IPv4 carried inside IPv6 ("::ffff:7f00:1", NAT64 64:ff9b::, 6to4 2002::,
  // Teredo 2001:0::) could point anywhere, so none of it counts as public.
  // fe80::/10 is link-local and fec0::/10 the old site-local range.
  return (
    v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89a-f]/.test(v6) ||
    v6.startsWith("::ffff:") || v6.startsWith("64:ff9b:") || v6.startsWith("2002:") ||
    v6.startsWith("2001:0:") || v6.startsWith("2001::")
  );
}

/**
 * An address the name resolves to, when every one of them is public. A
 * public-looking name can point anywhere — "169.254.169.254.nip.io" is the
 * metadata service — so the name alone is not enough. Unresolvable counts as
 * not public.
 */
async function publicAddress(hostname: string, seen: Map<string, Promise<LookupAddress | null>>): Promise<LookupAddress | null> {
  let answer = seen.get(hostname);
  if (!answer) {
    answer = lookup(hostname, { all: true })
      .then((addresses) =>
        addresses.length > 0 && addresses.every((a) => !isPrivateAddress(a.address)) ? addresses[0] : null
      )
      .catch(() => null);
    seen.set(hostname, answer);
  }
  return answer;
}

/** A logo is small; anything bigger is not one. */
const MAX_IMAGE_BYTES = 2_000_000;

/**
 * Fetches a public image here rather than letting Chrome do it, connecting only
 * to the address that was checked. Chrome would look the name up again, and a
 * name can answer with a public address for the check and a private one a
 * moment later. Redirects are not followed: they could point anywhere.
 */
export function fetchPinned(url: URL, address: LookupAddress): Promise<{ status: number; contentType: string; body: Buffer } | null> {
  const pinned: LookupFunction = (_host, options, callback) => {
    if (options.all) callback(null, [address]);
    else callback(null, address.address, address.family);
  };
  return new Promise((resolve) => {
    const get = url.protocol === "https:" ? https.get : http.get;
    const req = get(url, { lookup: pinned, timeout: 10_000 }, (res) => {
      const status = res.statusCode ?? 0;
      if (status < 200 || status >= 300) {
        res.resume();
        return resolve(null);
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_IMAGE_BYTES) {
          req.destroy();
          resolve(null);
        } else chunks.push(chunk);
      });
      res.on("end", () =>
        resolve({ status, contentType: res.headers["content-type"] ?? "application/octet-stream", body: Buffer.concat(chunks) })
      );
      res.on("error", () => resolve(null));
    });
    // `timeout` only notices silence; a server sending a byte at a time would
    // hold the PDF up for good without a deadline on the whole fetch.
    const deadline = setTimeout(() => req.destroy(), 10_000);
    req.on("close", () => {
      clearTimeout(deadline);
      // After a full body this does nothing; after a cut-off one it ends the wait.
      resolve(null);
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
  });
}

export interface PdfRequest {
  /** The print page's path and query, from the app's root. */
  path: string;
  /** The caller's cookies, so the page loads as them. */
  cookies: { name: string; value: string }[];
  /** The workspace the caller's request resolved to, so the page reads the same one. */
  workspaceId: string;
}

/** Chrome is heavy, so a server makes this many PDFs at once and queues the rest. */
const MAX_RENDERS = 2;
let running = 0;
const waiting: Array<() => void> = [];

/**
 * A place among the renders running at once. A finishing render hands its place
 * straight to the next one waiting rather than freeing it, so a caller arriving
 * in between can never squeeze in and make it MAX_RENDERS + 1.
 */
export async function renderSlot(): Promise<() => void> {
  if (running < MAX_RENDERS) running += 1;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  };
}

export async function renderPdf({ path, cookies, workspaceId }: PdfRequest): Promise<Uint8Array> {
  // The configured app URL, never the request's Host header: the browser
  // carries the caller's session, so it only ever opens this app.
  const base = new URL(getAppBaseUrl());
  const release = await renderSlot();
  let browser: Browser;
  try {
    browser = await getSharedBrowser();
  } catch (e) {
    release();
    throw e;
  }
  let page: Awaited<ReturnType<Browser["newPage"]>> | null = null;
  try {
    page = await browser.newPage();
    await browser.setCookie(
      ...cookies.map((c) => ({ name: c.name, value: c.value, domain: base.hostname, path: "/", secure: base.protocol === "https:" }))
    );
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    const ownHeaders: Record<string, string> = {
      [WORKSPACE_HEADER_NAME]: workspaceId,
      ...(bypass ? { "x-vercel-protection-bypass": bypass } : {}),
    };
    // The page shows a logo from whatever URL the org saved, so the workspace
    // and the bypass secret go only to the app itself, and nothing else is
    // fetched from inside the server's network.
    await page.setRequestInterception(true);
    const lookups = new Map<string, Promise<LookupAddress | null>>();
    page.on("request", (request) => {
      void (async () => {
        const url = new URL(request.url());
        if (url.origin === base.origin) {
          await request.continue({ headers: { ...request.headers(), ...ownHeaders } });
          return;
        }
        if (url.protocol === "data:" || url.protocol === "blob:") {
          await request.continue();
          return;
        }
        const address =
          request.method() === "GET" && isPublicWebUrl(url)
            ? await publicAddress(url.hostname.replace(/\.+$/, ""), lookups)
            : null;
        const fetched = address ? await fetchPinned(url, address) : null;
        if (fetched) await request.respond(fetched);
        else await request.abort("blockedbyclient");
      })().catch(() => {
        // The page closed while the name was being looked up: nothing to answer.
      });
    });

    const response = await page.goto(new URL(path, base).toString(), { waitUntil: "load", timeout: 30_000 });
    if (!response?.ok()) throw new Error(`The print page answered ${response?.status() ?? "nothing"}.`);
    await page.waitForSelector("#billing-print-root .billing-sheet", { timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    if (page) {
      await page.close().catch(() => {});
    }
    release();
  }
}
