# Board Workflow Management — Implementation Plan

## Overview

A dedicated UI for configuring board workflows. Users can define which column-to-column task moves are allowed. When a workflow is configured, only those transitions are permitted; otherwise, all moves remain allowed (backward compatible).

---

## 1. Data Model

### New Table: `column_transitions`

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK, default `gen_random_uuid()` | Primary key |
| `board_id` | UUID | NOT NULL, FK → boards(id) ON DELETE CASCADE | Board this transition belongs to |
| `from_column_id` | UUID | NOT NULL, FK → columns(id) ON DELETE CASCADE | Source column |
| `to_column_id` | UUID | NOT NULL, FK → columns(id) ON DELETE CASCADE | Target column |
| `created_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Audit |

**Unique constraint:** `(board_id, from_column_id, to_column_id)` — no duplicate transitions.

**Check constraint:** `from_column_id != to_column_id` — same-column moves are always allowed (reorder), no need to store.

**Indexes:**
- `idx_column_transitions_board` on `(board_id)` — for fetching all transitions for a board
- `idx_column_transitions_lookup` on `(board_id, from_column_id, to_column_id)` — for validation

### Migration File

- **Path:** `drizzle/0021_column_transitions.sql`
- **Schema update:** Add `columnTransitions` table to `schema.ts`

---

## 2. API Endpoints

### GET `/api/boards/[boardId]/workflow`

**Purpose:** Fetch workflow configuration for a board.

**Auth:** User must have access to the board (via workspace).

**Response:**
```json
{
  "ok": true,
  "workflow": {
    "boardId": "uuid",
    "transitions": [
      { "fromColumnId": "uuid", "toColumnId": "uuid" }
    ],
    "columns": [
      { "id": "uuid", "name": "To Do", "position": 0 },
      ...
    ]
  }
}
```

**Logic:**
- Verify board exists and user has access
- Fetch columns for the board (ordered by position)
- Fetch all transitions for the board
- Return columns + transitions

---

### PUT `/api/boards/[boardId]/workflow`

**Purpose:** Replace workflow configuration.

**Auth:** User must have edit access to the board.

**Body:**
```json
{
  "transitions": [
    { "fromColumnId": "uuid", "toColumnId": "uuid" },
    ...
  ]
}
```

**Validation:**
- `fromColumnId` and `toColumnId` must belong to the board
- `fromColumnId !== toColumnId`
- No duplicates

**Logic:**
- Delete existing transitions for the board
- Insert new transitions in a transaction

---

## 3. Task Move Validation

### Update: `POST /api/tasks/move`

**Before** performing the move:

1. Get `fromColumnId` (current task column) and `toColumnId` (target).
2. If `fromColumnId === toColumnId` → allow (reorder within column).
3. Check if board has any workflow configured:
   - Query: `SELECT 1 FROM column_transitions WHERE board_id = ? LIMIT 1`
   - If no rows → allow (no workflow = all moves allowed).
4. If workflow exists:
   - Query: `SELECT 1 FROM column_transitions WHERE board_id = ? AND from_column_id = ? AND to_column_id = ?`
   - If no row → return `400` with error: `"Workflow does not allow moving tasks from this column to the target column"`.

### Update: `PATCH /api/tasks/[taskId]` (when `columnId` changes)

Apply the same validation when `columnId` is in the update payload.

---

## 4. Dedicated Workflow Management UI

### Route

**Path:** `/board/[boardId]/workflow`

**Layout:** Uses existing `board/layout.tsx` (DashboardHeader). User stays in board context.

---

### Page Structure

```
/board/[boardId]/workflow/page.tsx     (Server component - fetch board, columns, auth)
/board/[boardId]/workflow/WorkflowManagementClient.tsx  (Client component - interactive UI)
```

---

### WorkflowManagementClient UI Layout

**Header Section:**
- Back link: `← Back to [Board Name]` → `/board/[boardId]`
- Title: "Workflow Configuration"
- Description: "Define which columns tasks can move between. Leave empty to allow all moves."

**Main Content:**

1. **Columns Overview**
   - List of columns (name, position) — read-only, for context
   - Note: "Column management is done on the board. Configure transitions below."

2. **Transitions Editor**
   - **Option A — Column-centric (recommended):**
     - For each column: "Tasks in **[Column Name]** can move to:"
     - Checkboxes for each other column (exclude self)
     - "Select all" / "Clear all" per row
   - **Option B — Matrix view:**
     - Rows = From columns, Columns = To columns
     - Checkbox at each cell (diagonal excluded)
   - **Option C — List editor:**
     - Add transition: From [dropdown] → To [dropdown]
     - List of added transitions with remove button

3. **Quick Actions**
   - "Allow all transitions" — pre-fill all possible transitions (except same-column)
   - "Clear all" — remove all transitions (revert to "allow all" behavior)
   - "Linear flow" — only allow To Do → In Progress → Done (if default columns exist by name; otherwise skip or make generic)

4. **Save / Cancel**
   - Primary: "Save workflow"
   - Secondary: "Cancel" (navigate back)
   - Show unsaved changes warning if user navigates away with edits

---

### Entry Point (Navigation)

Add a "Workflow" or "Configure workflow" link so users can reach the dedicated page:

**Location:** Board header (BoardClient.tsx), next to BoardSwitcher or in a board actions menu.

**Options:**
- **A:** Settings icon (gear) next to board name → dropdown with "Workflow", "Board settings" (future)
- **B:** Direct "Workflow" link/button in header
- **C:** Under a "..." more menu

**Recommendation:** Add a "Workflow" button or link in the board header bar (when not readOnly), e.g. next to "Add Task" or in the column summary row. Example: `Workflow` link that goes to `/board/[boardId]/workflow`.

---

## 5. Client-Side UX Enhancements (Phase 2)

When workflow is configured, improve drag-and-drop UX:

1. **Fetch workflow** when loading board (or with board data).
2. **Disable invalid drop targets** — gray out or hide drop zones for columns that don't allow the transition from the task's current column.
3. **Tooltip** on hover over disabled column: "Workflow does not allow moving tasks from [X] to [Y]."
4. **Visual feedback** — e.g. dim invalid columns during drag.

---

## 6. File Changes Summary

| File | Action |
|------|--------|
| `drizzle/0021_column_transitions.sql` | Create (migration) |
| `src/db/schema.ts` | Add `columnTransitions` table |
| `src/app/api/boards/[boardId]/workflow/route.ts` | Create (GET, PUT) |
| `src/app/board/[boardId]/workflow/page.tsx` | Create (server page) |
| `src/app/board/[boardId]/workflow/WorkflowManagementClient.tsx` | Create (client UI) |
| `src/app/api/tasks/move/route.ts` | Add workflow validation |
| `src/app/api/tasks/[taskId]/route.ts` | Add workflow validation when columnId changes |
| `src/app/board/[boardId]/BoardClient.tsx` | Add "Workflow" link in header |

---

## 7. Implementation Order

| Phase | Tasks |
|-------|-------|
| **1. Schema** | Migration, schema.ts update |
| **2. API** | GET/PUT workflow endpoints |
| **3. Validation** | Update move + PATCH task with workflow check |
| **4. Page shell** | Create workflow page + layout |
| **5. UI** | WorkflowManagementClient with column-centric editor |
| **6. Navigation** | Add Workflow link in BoardClient |
| **7. Polish** | Client-side invalid drop feedback (optional) |

---

## 8. Edge Cases & Defaults

| Case | Behavior |
|------|----------|
| New board, no workflow | No transitions stored → all moves allowed |
| User adds new column | New column has no transitions; user configures in workflow UI |
| User deletes column | CASCADE removes transitions involving that column |
| Empty transitions array on PUT | Valid — means "no workflow", all moves allowed |
| Portal / read-only board | Workflow page not shown; no moves anyway |

---

## 9. Permissions

- **View workflow:** Same as view board (workspace member).
- **Edit workflow:** Same as edit board (workspace member with create/edit boards permission).
- Reuse existing workspace/board access checks from other board APIs.

---

## 10. RLS (Row Level Security)

If using Supabase RLS, add policies for `column_transitions`:

- `SELECT`: User can select if they have access to the board's workspace
- `INSERT`/`UPDATE`/`DELETE`: User can modify if they have edit access to the board

(Match policies to `boards` table access pattern.)
