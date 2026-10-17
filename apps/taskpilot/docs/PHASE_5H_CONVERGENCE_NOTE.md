# Phase 5H Schema Cleanup & Migration Convergence Note

## 1. Phase 5H Final Status
- **Invitation Table Removed**: The empty `task_collaborator_invitations` table was cleanly dropped in Migration 0072. Zero active application queries or models reference it.
- **Task Collaborators Preserved as Historical Audit Data**: The `task_collaborators` table and its 4 historical rows are preserved in PostgreSQL as immutable audit/provenance records. Active application authorization and task access are 100% decoupled from this table.
- **Lineage Columns Preserved**: The `delegated_from_task_id`, `delegated_from_org_id`, `delegated_to_org_id`, and `delegated_to_user_id` columns on `tasks` remain intact in PostgreSQL to guarantee historical provenance for Clone 1 and Clone 2. Active runtime queries, board, search, dashboard, and escalation paths do not depend on them.
- **Contractor Roster Preserved**: `contractor_roster` (3 rows) is permanently preserved and remains authoritative for the reusable collaborator circle in `TaskDelegationManager` and privacy boundaries.
- **Org Delegation Links Preserved**: `org_delegation_links` remains preserved for inter-organization connection settings.
- **Archived Clones Preserved**: Historical cloned tasks (`874aff31-bae4-401f-a652-af4369777a7b` and `47305020-875c-4387-a118-069f1a430423`) remain preserved in the database with `completed_at` timestamps.
- **Canonical Delegation Tree Active**:
  ```
  Root Task (719b0ede-0c5c-457c-9212-a3cd591f6e21)
    Apple (3e7f888d...)
      └── Hop 1: 758ffa6d-cdd3-4215-ae77-814e80f4578a (Apple → Codexe)
            └── Hop 2: 08494d00-e508-48b5-a243-abb884ae09b0 (Codexe → 3rd party)
                  └── Hop 3: 069889df-7e54-45ab-9c4c-c8934f389b70 (3rd party → Ajay's)
  ```
- **Legacy Authorization Fallback Removed**: Authorization checks strictly enforce membership in the task-owning organization or an active edge in `task_delegations`.
- **Legacy Writes Remain Blocked**: All new collaboration edges are written exclusively to `task_delegations`.
- **Canonical `task_delegations` is the Source of Truth**: All delegation queries, tree navigation, subtree revocation, and privacy boundaries read `task_delegations`.

---

## 2. CASCADE Correction
"The invitation table had zero rows and zero catalog dependencies at migration time. The executed DROP used CASCADE, although CASCADE was unnecessary. The dependency audit confirmed that CASCADE removed no additional application objects. No rollback is required."

In `drizzle/0072_drop_task_collaborator_invitations.sql`, the SQL statement has been finalized to the non-CASCADE form:
```sql
DROP TABLE IF EXISTS "task_collaborator_invitations";
```
Because the migration file had not been committed or shared upstream, correcting the source migration avoids propagating `CASCADE` without requiring any database rollback or modification to production data.

---

## 3. Archived Clone Technical Debt
Phase 5H introduced `src/lib/tasks/clone-exclusion.ts`, which defines:
- Clone 1: `874aff31-bae4-401f-a652-af4369777a7b` (Apple $\to$ Codexe historical clone)
- Clone 2: `47305020-875c-4387-a118-069f1a430423` (Codexe $\to$ 3rd party historical clone)

**Why these IDs exist:**
1. These two historical tasks were created by the legacy clone-based delegation engine and retired during Phase 5F.
2. They are intentionally preserved in the database to maintain provenance, historical worklogs, and audit trails.
3. They must not appear in active task discovery surfaces (Board, Search, Dashboard, Organization Task Lists).
4. Rather than using an ad-hoc column or mutating the tasks, an explicit exclusion list (`notInArray(tasks.id, [...ARCHIVED_LEGACY_CLONE_IDS])`) is used across active surfaces.
5. This is documented as a temporary historical compatibility mechanism / technical debt item. In a future database modernization phase, once a broader schema-wide archival strategy is defined, these explicit constant IDs can be replaced with a general archival status flag.
