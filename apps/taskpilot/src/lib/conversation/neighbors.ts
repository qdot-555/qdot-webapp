import { and, eq, inArray } from "drizzle-orm";
import { memberships, organizations, taskAssignees } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { isLiveDelegationNode, loadTaskDelegations } from "@/lib/tasks/delegation-tree";
import type { ViewerSeat } from "./audience-policy";

/**
 * Conversation neighbours: the organizations directly linked to a viewer's organization on one
 * task — the one that delegated it to them (their "owner") and the ones they delegated it to
 * (their "collaborators"). Each organization only ever deals with these, never with siblings or
 * organizations further up or down the chain.
 */

export type NeighborOrg = {
  orgId: string;
  orgName: string;
  relation: "parent" | "child";
  /** The seat its people hold on this task (how the audience rules see them). */
  seat: { kind: "owner"; orgId: string } | { kind: "delegate"; orgId: string; parentOrgId: string };
  /** The delegation edge into that org (null for the owner organization). */
  edgeId: string | null;
};

export type TaskNeighbors = { selfOrgId: string | null; neighbors: NeighborOrg[] };

/** The viewer's own organization and its live neighbours on this task. */
export async function loadTaskNeighbors(db: DbExecutor, taskId: string, viewer: ViewerSeat): Promise<TaskNeighbors> {
  if (viewer.kind === "customer") return { selfOrgId: null, neighbors: [] };
  if (viewer.kind === "legacy") return { selfOrgId: viewer.orgId, neighbors: [] };
  const nodes = await loadTaskDelegations(db, taskId);
  const live = nodes.filter((n) => isLiveDelegationNode(nodes, n));
  const out: Omit<NeighborOrg, "orgName">[] = [];

  if (viewer.kind === "owner") {
    for (const n of live.filter((n) => n.parentDelegationId === null)) {
      out.push({ orgId: n.delegatedToOrgId, relation: "child", seat: { kind: "delegate", orgId: n.delegatedToOrgId, parentOrgId: n.delegatedByOrgId }, edgeId: n.id });
    }
  } else {
    const own = live.find((n) => n.id === viewer.delegationId);
    if (own) {
      const parentEdge = own.parentDelegationId ? live.find((n) => n.id === own.parentDelegationId) ?? null : null;
      out.push({
        orgId: own.delegatedByOrgId,
        relation: "parent",
        seat: parentEdge
          ? { kind: "delegate", orgId: parentEdge.delegatedToOrgId, parentOrgId: parentEdge.delegatedByOrgId }
          : { kind: "owner", orgId: own.delegatedByOrgId },
        edgeId: parentEdge?.id ?? null,
      });
      for (const n of live.filter((n) => n.parentDelegationId === own.id)) {
        out.push({ orgId: n.delegatedToOrgId, relation: "child", seat: { kind: "delegate", orgId: n.delegatedToOrgId, parentOrgId: n.delegatedByOrgId }, edgeId: n.id });
      }
    }
  }
  if (out.length === 0) return { selfOrgId: viewer.orgId, neighbors: [] };
  const names = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(inArray(organizations.id, [...new Set(out.map((n) => n.orgId))]));
  const nameOf = new Map(names.map((o) => [o.id, o.name]));
  return { selfOrgId: viewer.orgId, neighbors: out.map((n) => ({ ...n, orgName: nameOf.get(n.orgId) ?? "Organization" })) };
}

/**
 * A neighbour organization's contacts on this task: its own people assigned to the task (by the
 * same rule that keeps assignee lists per organization); if it assigned nobody, its owners and
 * admins — so there is always someone to ask. Active members only.
 */
export async function loadNeighborContacts(db: DbExecutor, taskId: string, neighbor: NeighborOrg): Promise<string[]> {
  const rows = await db
    .select({ userId: taskAssignees.userId, delegationId: taskAssignees.delegationId, sourceOrgId: taskAssignees.sourceOrgId })
    .from(taskAssignees)
    .where(eq(taskAssignees.taskId, taskId));
  const assigned = rows
    .filter((a) =>
      neighbor.seat.kind === "owner"
        ? !a.delegationId && (!a.sourceOrgId || a.sourceOrgId === neighbor.orgId)
        : a.delegationId === neighbor.edgeId || a.sourceOrgId === neighbor.orgId
    )
    .map((a) => a.userId);
  const members = await db
    .select({ userId: memberships.userId, role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.orgId, neighbor.orgId), eq(memberships.status, "active")));
  const active = new Set(members.filter((m) => m.role !== "collaborator").map((m) => m.userId));
  const contacts = [...new Set(assigned)].filter((id) => active.has(id));
  if (contacts.length > 0) return contacts;
  return members.filter((m) => m.role === "owner" || m.role === "admin").map((m) => m.userId);
}

// ---------------------------------------------------------------------------
// Mention masking
// ---------------------------------------------------------------------------

export const MASKED_MEMBER_LABEL = "@someone from another organization";
export const MASKED_CUSTOMER_LABEL = "@a customer";

const SPAN_RE = /<span\b([^>]*)\bdata-mention\b([^>]*)>([\s\S]*?)<\/span>/gi;
const TOKEN_RE = /@\[([^\]]+)\]\((member|customer):([0-9a-fA-F-]{36})\)/g;
const attr = (attrs: string, name: string) => attrs.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i"))?.[1] ?? null;

/**
 * Replaces the mention chips a reader may not see by a neutral label (no name, no id). Works on
 * stored rich text (mention spans) and on plain-text tokens.
 */
export function maskMentions(body: string, nameable: (type: "member" | "customer", id: string) => boolean): string {
  const masked = (type: string) => (type === "customer" ? MASKED_CUSTOMER_LABEL : MASKED_MEMBER_LABEL);
  return body
    .replace(SPAN_RE, (whole, a1: string, a2: string) => {
      const attrs = `${a1} ${a2}`;
      const type = attr(attrs, "data-type");
      const id = attr(attrs, "data-id");
      if ((type !== "member" && type !== "customer") || !id) return whole;
      return nameable(type, id) ? whole : `<span>${masked(type)}</span>`;
    })
    .replace(TOKEN_RE, (whole, _label: string, type: string, id: string) =>
      nameable(type as "member" | "customer", id) ? whole : masked(type)
    );
}

/** Member ids mentioned in some bodies (spans and tokens). */
export function mentionedMemberIds(bodies: readonly string[]): string[] {
  const ids = new Set<string>();
  for (const b of bodies) {
    for (const m of b.matchAll(SPAN_RE)) {
      const attrs = `${m[1]} ${m[2]}`;
      if (attr(attrs, "data-type") === "member") {
        const id = attr(attrs, "data-id");
        if (id) ids.add(id);
      }
    }
    for (const m of b.matchAll(TOKEN_RE)) if (m[2] === "member") ids.add(m[3]);
  }
  return [...ids];
}

/**
 * For one reader: a function that masks, in message bodies, every mentioned person outside the
 * reader's own organization and its direct neighbours on this task (so a sibling branch or a
 * deeper organization never learns another organization's staff), and every customer for a
 * reader who may not see the task's customers.
 */
export async function buildMentionMasker(
  db: DbExecutor,
  taskId: string,
  viewer: ViewerSeat,
  bodies: readonly string[]
): Promise<(body: string) => string> {
  const ids = mentionedMemberIds(bodies);
  const customersVisible = viewer.kind === "owner" || viewer.kind === "customer";
  if (ids.length === 0 && customersVisible) return (b) => b;
  const { selfOrgId, neighbors } = await loadTaskNeighbors(db, taskId, viewer);
  const visibleOrgs = new Set([selfOrgId, ...neighbors.map((n) => n.orgId)].filter((x): x is string => Boolean(x)));
  const rows = ids.length
    ? await db.select({ userId: memberships.userId, orgId: memberships.orgId }).from(memberships).where(inArray(memberships.userId, ids))
    : [];
  const nameableMembers = new Set(rows.filter((r) => visibleOrgs.has(r.orgId)).map((r) => r.userId));
  nameableMembers.add(viewer.userId);
  return (body) => maskMentions(body, (type, id) => (type === "customer" ? customersVisible : nameableMembers.has(id)));
}

/** Notification previews go to readers in several organizations: no names in them. */
export function anonymizeMentionsForPreview(body: string): string {
  return maskMentions(body, () => false).replaceAll(MASKED_MEMBER_LABEL, "@someone").replaceAll(MASKED_CUSTOMER_LABEL, "@someone");
}
