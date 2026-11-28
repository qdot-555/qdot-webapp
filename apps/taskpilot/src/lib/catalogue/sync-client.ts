/**
 * What the two Products & Services stores — the items (`items-store.ts`) and
 * the categories, groups and price lists (`collections-store.ts`) — share about
 * keeping an in-memory copy in step with the server.
 *
 * The rules they both follow:
 *
 * - Every save is tagged with the workspace the list was loaded from. The
 *   server refuses one that no longer matches the active workspace (409), and
 *   the store then reloads rather than retrying it somewhere it was not meant.
 * - A workspace switch starts a new generation. Saves still queued from the old
 *   one are dropped, a load that was in flight is ignored when it lands, and
 *   the next load is a fresh request rather than the old one's promise.
 * - Saves go one after another, so a later diff never lands before an earlier
 *   one. A refused save or a conflict reloads the list once the queue is empty.
 * - What an earlier version kept in this browser is only ever copied up when
 *   someone asks, into the workspace they are looking at. Asking, or saying no,
 *   is remembered per workspace, and the browser's copy is never deleted.
 */

import { toast } from "sonner";
import { WORKSPACE_SWITCHED_EVENT } from "@/lib/workspace-events";

/** Fired by the workspace switcher; the catalogue belongs to a workspace. */
export { WORKSPACE_SWITCHED_EVENT };

/** The server's `code` for a save tagged with a workspace that is not active. */
const WORKSPACE_MISMATCH = "workspace_mismatch";

export const CONFLICT_MESSAGE = "Someone else changed this item; showing the latest.";

/** A save made for a workspace that is no longer the active one. */
export class WorkspaceMismatchError extends Error {}

export async function readJson(res: Response) {
  const body = await res.json().catch(() => null);
  if (res.status === 409 && body?.code === WORKSPACE_MISMATCH) {
    throw new WorkspaceMismatchError(
      "The workspace changed before this was saved, so it was not saved. Showing the current workspace."
    );
  }
  if (!res.ok || !body?.ok) {
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  return body;
}

/** What a batch POST answers: new versions for what saved, and what was refused. */
export interface BatchResult {
  saved: Record<string, string>;
  conflicts: string[];
}

export function readBatchResult(body: { saved?: unknown; conflicts?: unknown }): BatchResult {
  const saved =
    body.saved && typeof body.saved === "object" ? (body.saved as Record<string, string>) : {};
  const conflicts = Array.isArray(body.conflicts)
    ? body.conflicts.filter((id): id is string => typeof id === "string")
    : [];
  return { saved, conflicts };
}

/**
 * The load and the save queue for one store.
 *
 * `fetcher` does the actual GET and is handed the generation it was started
 * in; it should drop what comes back if `isCurrent(gen)` is false by then.
 */
export class CatalogueSync {
  generation = 0;
  /** Saves queued in this generation and not finished yet. */
  pending = 0;
  /**
   * Every save ever queued, never reset. A load notes it when it starts: if it
   * moved by the time the answer lands, a save went through (or is on its way)
   * since that answer was read, even if `pending` is back to 0.
   */
  writes = 0;
  private needsReload = false;
  private chain: Promise<unknown> = Promise.resolve();
  private loading: { gen: number; writes: number; promise: Promise<void> } | null = null;

  constructor(private fetcher: (gen: number, quiet: boolean) => Promise<void>) {}

  isCurrent(gen: number) {
    return gen === this.generation;
  }

  /**
   * Load, or join the load already running in this generation. Not one started
   * before a save was queued: its answer is dropped as older than that save, so
   * a reload asked for after it (a conflict, a failure) would never happen.
   */
  load(quiet = false): Promise<void> {
    const running = this.loading;
    if (running && running.gen === this.generation && running.writes === this.writes) return running.promise;
    const gen = this.generation;
    const promise: Promise<void> = this.fetcher(gen, quiet).finally(() => {
      if (this.loading?.promise === promise) this.loading = null;
    });
    this.loading = { gen, writes: this.writes, promise };
    return promise;
  }

  /** A new workspace, or a test starting over: forget every save and load. */
  reset() {
    this.generation++;
    this.pending = 0;
    this.needsReload = false;
    this.chain = Promise.resolve();
    this.loading = null;
  }

  /** What is on screen is not what the server has; reload once saves settle. */
  markStale() {
    this.needsReload = true;
  }

  /**
   * Queue a save. Resolves true when it went through, false when it failed or
   * was dropped by a workspace switch (after a toast for a failure).
   */
  enqueue(task: (gen: number) => Promise<void>): Promise<boolean> {
    const gen = this.generation;
    this.pending++;
    this.writes++;
    let ok = true;
    const entry = this.chain
      .then(() => {
        if (!this.isCurrent(gen)) {
          ok = false;
          return;
        }
        return task(gen);
      })
      .catch((e) => {
        ok = false;
        if (!this.isCurrent(gen)) return;
        toast.error(e instanceof Error ? e.message : "Could not save changes");
        this.needsReload = true;
      })
      .then(() => {
        if (!this.isCurrent(gen)) return;
        this.pending = Math.max(0, this.pending - 1);
        // Reload once the queue is empty: until then what is on screen includes
        // saves still on their way, which a reload would wipe.
        if (this.pending === 0 && this.needsReload) {
          this.needsReload = false;
          return this.load(true);
        }
      })
      .then(() => ok);
    this.chain = entry;
    return entry;
  }
}

// --- What an earlier version kept in this browser ----------------------------

export type LegacyDecision = "imported" | "dismissed";

/**
 * A list from an old localStorage key. Anything unreadable reads as empty, and
 * an id seen twice keeps its first row: the server refuses a save that names
 * one id twice.
 */
export function readLegacyList<T extends { id: string }>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return (parsed as T[]).filter((r) => {
      if (!r || typeof r.id !== "string" || r.id === "" || seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });
  } catch {
    return [];
  }
}

function readDecisions(flagKey: string): Record<string, LegacyDecision> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(flagKey) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, LegacyDecision>) : {};
  } catch {
    return {};
  }
}

/** Whether the browser's copy was already imported into, or dismissed for, this workspace. */
export function legacyDecided(flagKey: string, workspaceId: string): boolean {
  return !!readDecisions(flagKey)[workspaceId];
}

export function markLegacy(flagKey: string, workspaceId: string, decision: LegacyDecision) {
  try {
    const decisions = readDecisions(flagKey);
    decisions[workspaceId] = decision;
    window.localStorage.setItem(flagKey, JSON.stringify(decisions));
  } catch {
    // Nothing to do: it will offer the import again next time, which is harmless.
  }
}
