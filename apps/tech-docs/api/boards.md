# Boards & Columns API

The Boards API provides Kanban board setup, custom column pipelines, WIP constraints, board cloning, and workflow automation.

## Endpoints

### 1. List Boards
- **Method**: `GET`
- **Path**: `/api/boards`
- **Auth**: Required
- **Source**: `src/app/api/boards/route.ts`

Returns boards belonging to the caller's active workspace.

#### Response (`200 OK`)
```json
{
  "ok": true,
  "data": [
    {
      "id": "board-uuid",
      "name": "Audit & Compliance 2026",
      "description": "Statutory audit task tracking",
      "columnsCount": 4,
      "tasksCount": 24,
      "isDefault": true
    }
  ]
}
```

---

### 2. Create Board
- **Method**: `POST`
- **Path**: `/api/boards`
- **Auth**: Required
- **Source**: `src/app/api/boards/route.ts`

#### Request
```json
{
  "name": "GST Monthly Filings",
  "description": "Client GST workflow"
}
```

---

### 3. Board Details
- **Method**: `GET`
- **Path**: `/api/boards/[boardId]`
- **Auth**: Required
- **Source**: `src/app/api/boards/[boardId]/route.ts`

Returns board properties, columns sorted by position, and task summaries.

---

### 4. Update Board
- **Method**: `PATCH`
- **Path**: `/api/boards/[boardId]`
- **Auth**: Required
- **Source**: `src/app/api/boards/[boardId]/route.ts`

---

### 5. Delete Board
- **Method**: `DELETE`
- **Path**: `/api/boards/[boardId]`
- **Auth**: Required
- **Source**: `src/app/api/boards/[boardId]/route.ts`

---

### 6. Clone Board
- **Method**: `POST`
- **Path**: `/api/boards/[boardId]/clone`
- **Auth**: Required
- **Source**: `src/app/api/boards/[boardId]/clone/route.ts`

Duplicates board columns, settings, and optionally cards into a new board instance.

#### Request
```json
{
  "name": "GST Monthly Filings (Copy)",
  "includeTasks": false
}
```

---

### 7. Board Columns Management
- **Endpoints**:
  - `GET /api/boards/[boardId]/columns` — List board columns.
  - `POST /api/boards/[boardId]/columns` — Add new column with color coding and WIP limit.
  - `PATCH /api/boards/[boardId]/columns/[columnId]` — Update column title, color, or limit.
  - `DELETE /api/boards/[boardId]/columns/[columnId]` — Delete column.
  - `POST /api/boards/[boardId]/columns/reorder` — Persist drag-and-drop column ordering.
- **Source**: `src/app/api/boards/[boardId]/columns/route.ts`

#### Reorder Columns Request
```json
{
  "columnIds": ["col-1-uuid", "col-2-uuid", "col-3-uuid"]
}
```

---

### 8. Board Workflow Rules
- **Method**: `GET, PUT`
- **Path**: `/api/boards/[boardId]/workflow`
- **Auth**: Required
- **Source**: `src/app/api/boards/[boardId]/workflow/route.ts`

Configures allowed transitions between columns, automated checklist validations, and auto-assignment rules upon moving cards.
