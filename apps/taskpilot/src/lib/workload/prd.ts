/**
 * Product requirements (PRD) — assignee workload v1
 *
 * Problem: Leads and ICs cannot see how assigned work is distributed across people in a workspace.
 *
 * Personas:
 * - IC: compare relative load (same visibility as workspace members list).
 * - Team lead / EM: balance work, spot overload and unassigned backlog.
 * - Admin: same as lead; export deferred to v1.1.
 *
 * RBAC: Any workspace role (owner, admin, member, viewer) with access via
 * validateWorkspaceAccess may read workload. Same roster visibility as
 * GET /api/workspaces/[workspaceId]/members (full org roster for org workspaces).
 *
 * Acceptance (v1):
 * - Aggregates only tasks on boards in the requested workspace; optional board filter.
 * - Due buckets use UTC calendar boundaries (documented in API response meta).
 * - Includes tasks in all columns (no “done” exclusion until column_kind exists).
 *
 * Rollout: ship behind standard deploy; no feature flag required for MVP.
 */

export {};
