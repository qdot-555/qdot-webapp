import { notInArray } from "drizzle-orm";
import { tasks } from "@/db/schema/boards";

/**
 * ARCHIVED LEGACY CLONE IDS (Technical Debt / Historical Compatibility Mechanism)
 *
 * Why these IDs exist:
 * - Clone 1: 874aff31-bae4-401f-a652-af4369777a7b (Apple -> Codexe historical clone)
 * - Clone 2: 47305020-875c-4387-a118-069f1a430423 (Codexe -> 3rd party historical clone)
 *
 * Rationale:
 * 1. These two tasks are intentionally preserved in PostgreSQL for complete historical
 *    provenance, worklog/audit integrity, and recovery.
 * 2. They must NOT appear in active task discovery surfaces (Board, Search, Dashboard, Org Tasks).
 * 3. Canonical task delegation is now fully represented by relationship edges in `task_delegations`.
 * 4. This constant list serves as an explicit, zero-impact exclusion mechanism without requiring
 *    additional schema columns or destructive changes to completed tasks.
 * 5. Future cleanup: Once a broader schema-level archival strategy is approved across all entities,
 *    these explicit constant IDs can be replaced with a durable table/status-level archival marker.
 */
export const ARCHIVED_LEGACY_CLONE_IDS = [
  "874aff31-bae4-401f-a652-af4369777a7b",
  "47305020-875c-4387-a118-069f1a430423",
] as const;

/**
 * Canonical filter to exclude retired legacy clone tasks from active surfaces
 * (boards, dashboard, search, organization task lists).
 *
 * This condition:
 * 1. Safely hides the two archived clones without depending on legacy lineage columns.
 * 2. Continues showing all active root tasks.
 * 3. Does NOT hide legitimate completed tasks (completed_at is NOT filtered).
 * 4. Preserves all query and board semantics.
 */
export function excludeArchivedClonesCondition() {
  return notInArray(tasks.id, [...ARCHIVED_LEGACY_CLONE_IDS]);
}

/**
 * In-memory check for whether a task ID is one of the retired legacy clones.
 */
export function isArchivedCloneId(taskId: string): boolean {
  return (ARCHIVED_LEGACY_CLONE_IDS as readonly string[]).includes(taskId);
}
