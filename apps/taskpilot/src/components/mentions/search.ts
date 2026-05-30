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
};
type RawCustomer = {
  id: string;
  customerName: string;
  companyName: string | null;
  email: string;
  hasPortalAccess: boolean;
};

/** Server-backed search scoped to a task's workspace (preferred). */
export function createTaskMentionSearch(taskId: string, limit = 6): MentionSearchFn {
  return async (query: string) => {
    const res = await fetch(API.MENTION_SEARCH({ taskId, q: query, limit }));
    const data = (await res.json()) as {
      ok: boolean;
      members?: RawMember[];
      customers?: RawCustomer[];
    };
    return {
      members: (data.members ?? []).map((x) => ({
        type: "member" as const,
        id: x.id,
        label: x.displayName,
        secondary: x.email || null,
        avatarUrl: x.avatarUrl,
      })),
      customers: (data.customers ?? []).map((x) => ({
        type: "customer" as const,
        id: x.id,
        label: x.customerName,
        secondary: x.companyName || x.email || null,
        avatarUrl: null,
        hasPortalAccess: x.hasPortalAccess,
      })),
    };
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
