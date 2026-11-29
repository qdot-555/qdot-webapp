/**
 * What a confirmed plan did, written back to its saved chat — and, when that
 * cannot be done for a while, kept in this browser until it can.
 *
 * Without it the server, a couple of minutes after a plan was claimed, says its
 * outcome is unknown: true, but less use than the result.
 */

import { completePlan } from "@/lib/help/chat-api";
import type { ActionResult } from "@/lib/help/run-action";

/**
 * Results that could not be recorded, kept in this browser until they are.
 * One list per person, so one person's are never sent as another's when they
 * share a browser.
 */
const UNRECORDED_PREFIX = "taskpilot:assistant-unrecorded:";
type Unrecorded = { chatId: string; messageId: string; result: ActionResult };

function readUnrecorded(owner: string): Unrecorded[] {
  try {
    const raw = window.localStorage.getItem(UNRECORDED_PREFIX + owner);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as Unrecorded[]) : [];
  } catch {
    return [];
  }
}

/**
 * Changes the stored list in one synchronous read-and-write, so what another
 * tab stored meanwhile is kept rather than written over with an older copy.
 */
function changeUnrecorded(owner: string, change: (list: Unrecorded[]) => Unrecorded[]) {
  try {
    const list = change(readUnrecorded(owner));
    if (list.length) window.localStorage.setItem(UNRECORDED_PREFIX + owner, JSON.stringify(list.slice(-20)));
    else window.localStorage.removeItem(UNRECORDED_PREFIX + owner);
  } catch {
    // Storage blocked: the server will say the outcome is unknown instead.
  }
}

/**
 * Writes what a claimed plan did. Without it the server, after a couple of
 * minutes, says the outcome is unknown — true, but less use than the result.
 * Tried for about half a minute; if the tab is closing or the line is down
 * that long, kept in this browser and sent the next time a page loads.
 */
export async function recordResult(
  chatId: string,
  messageId: string,
  result: ActionResult,
  /** Who confirmed it, so a kept result is only ever sent as them. */
  owner: string | null
): Promise<void> {
  const waits = [0, 1000, 2000, 4000, 8000, 15000];
  for (const ms of waits) {
    if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
    if (!worthRetrying(await completePlan(chatId, messageId, result))) return;
  }
  if (typeof window !== "undefined" && owner) {
    changeUnrecorded(owner, (list) => [...list.filter((item) => item.messageId !== messageId), { chatId, messageId, result }]);
  }
}

/** Flushes already under way, by person, so two calls do not send the same results twice. */
const flushing = new Set<string>();

/**
 * Sends the results kept for `owner` from an earlier page. Run when the store
 * learns who is signed in, so only that person's are sent, as them; stops if
 * `signedIn` turns false (they signed out, or someone else signed in).
 */
export async function flushResults(owner: string, signedIn: () => boolean): Promise<void> {
  if (typeof window === "undefined" || flushing.has(owner)) return;
  const kept = readUnrecorded(owner);
  if (!kept.length) return;
  flushing.add(owner);
  try {
    for (const item of kept) {
      // Signed out, or someone else signed in, meanwhile: theirs wait.
      if (!signedIn()) return;
      if (!worthRetrying(await completePlan(item.chatId, item.messageId, item.result))) {
        changeUnrecorded(owner, (list) => list.filter((entry) => entry.messageId !== item.messageId));
      }
    }
  } finally {
    flushing.delete(owner);
  }
}

/**
 * Recorded (2xx), or refused for good (4xx: the chat deleted, the row already
 * settled) — either way done. Only no answer, a rate limit or a server error
 * is retried.
 */
export function worthRetrying(status: number): boolean {
  return status === 0 || status === 429 || status >= 500;
}
