import { API } from "@/lib/api-paths";
import type { MentionSuggestion } from "@/components/mentions/types";

export type MentionSearchResult = {
  members: MentionSuggestion[];
  customers: MentionSuggestion[];
};

export type MentionSearchFn = (query: string) => Promise<MentionSearchResult>;

type RawMember = {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  /** Set for a person of another organization (the task's owner or a collaborator). */
  organizationName?: string;
};
type RawCustomer = {
  id: string;
  customerName: string;
  companyName: string | null;
  email: string;
  hasPortalAccess: boolean;
};

const EMPTY: MentionSearchResult = { members: [], customers: [] };

/** Short-lived client cache so typing backspace / re-opening @ feels instant. */
const CACHE_TTL_MS = 30_000;
const CACHE_MAX = 40;

type CacheEntry = { at: number; result: MentionSearchResult };
const searchCache = new Map<string, CacheEntry>();

function cacheGet(key: string): MentionSearchResult | null {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    searchCache.delete(key);
    return null;
  }
  return hit.result;
}

function cacheSet(key: string, result: MentionSearchResult) {
  if (searchCache.size >= CACHE_MAX) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
  searchCache.set(key, { at: Date.now(), result });
}

function mapMembers(rows: RawMember[]): MentionSuggestion[] {
  return rows.map((x) => ({
    type: "member" as const,
    id: x.id,
    label: x.displayName,
    secondary: x.organizationName || x.email || null,
    avatarUrl: x.avatarUrl,
  }));
}

function mapCustomers(rows: RawCustomer[]): MentionSuggestion[] {
  return rows.map((x) => ({
    type: "customer" as const,
    id: x.id,
    label: x.customerName,
    secondary: x.companyName || x.email || null,
    avatarUrl: null,
    hasPortalAccess: x.hasPortalAccess,
  }));
}

/**
 * Server-backed search scoped to a task. With `audience` (a conversation message being written),
 * only people who will read that message are suggested; without it, the task description's readers.
 */
export function createTaskMentionSearch(taskId: string, limit = 6, audience?: string | null): MentionSearchFn {
  return async (query: string) => {
    const q = query.trim();
    const cacheKey = `${taskId}|${audience ?? ""}|${limit}|${q.toLowerCase()}`;
    const cached = cacheGet(cacheKey);
    if (cached) return cached;

    const res = await fetch(API.MENTION_SEARCH({ taskId, q, limit, audience }));
    if (!res.ok) return EMPTY;
    const data = (await res.json()) as {
      ok: boolean;
      members?: RawMember[];
      customers?: RawCustomer[];
    };
    if (!data.ok) return EMPTY;

    const result: MentionSearchResult = {
      members: mapMembers(data.members ?? []),
      customers: mapCustomers(data.customers ?? []),
    };
    cacheSet(cacheKey, result);
    return result;
  };
}

type LocalMember = { userId: string; displayName: string; avatarUrl: string | null };
type LocalCustomer = {
  id: string;
  customerName: string;
  companyName?: string | null;
  email?: string | null;
  userId?: string | null;
};

/**
 * Client-side search over already-loaded lists. Used where no task id exists
 * yet (e.g. the create-task sheet), avoiding an extra network round-trip.
 */
export function createLocalMentionSearch(
  members: LocalMember[],
  customers: LocalCustomer[],
  limit = 6
): MentionSearchFn {
  return async (query: string) => {
    const q = query.trim().toLowerCase();
    const matchMember = (m: LocalMember) =>
      !q || m.displayName.toLowerCase().includes(q);
    const matchCustomer = (c: LocalCustomer) =>
      !q ||
      c.customerName.toLowerCase().includes(q) ||
      (c.companyName ?? "").toLowerCase().includes(q) ||
      (c.email ?? "").toLowerCase().includes(q);

    return {
      members: members
        .filter(matchMember)
        .slice(0, limit)
        .map((m) => ({
          type: "member" as const,
          id: m.userId,
          label: m.displayName,
          secondary: null,
          avatarUrl: m.avatarUrl,
        })),
      customers: customers
        .filter(matchCustomer)
        .slice(0, limit)
        .map((c) => ({
          type: "customer" as const,
          id: c.id,
          label: c.customerName,
          secondary: c.companyName || c.email || null,
          avatarUrl: null,
          hasPortalAccess: Boolean(c.userId),
        })),
    };
  };
}
