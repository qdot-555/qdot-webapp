/**
 * Phase 2 design (future) — not implemented until schema exists.
 *
 * Done exclusion:
 * - Preferred: `columns.column_kind` enum (`backlog` | `in_progress` | `done`) or
 *   `tasks.completed_at` timestamptz. Workload queries exclude rows in done columns
 *   or with completed_at set.
 * - Avoid inferring “Done” from column name heuristics in production.
 *
 * Worklog / capacity:
 * - Add `task_worklog` (task_id, user_id, minutes, logged_at) or reuse a worklog table
 *   from requirements. Extend WorkloadSuccessResponse with optional:
 *   `loggedHoursByAssignee`, `schemaVersion: 2`.
 *
 * Reports hub:
 * - Prefer `/dashboard/reports` (or `/reports`) with tabs (Workload | Trends) when
 *   day/month/year analytics ship; keep `/settings/workload` redirecting to the
 *   canonical workload route for backward compatibility.
 */

export {};
