# Client Portal API

The Client Portal API serves external clients, giving them isolated visibility into dedicated deliverables and progress boards without exposing internal communications, internal workload, or unassigned tasks.

## Endpoints

### 1. List Portal Boards
- **Method**: `GET`
- **Path**: `/api/portal/boards`
- **Auth**: Client Portal Session / Guest Token
- **Source**: `src/app/api/portal/boards/route.ts`

Returns boards explicitly shared with the authenticated customer organization.

#### Response (`200 OK`)
```json
{
  "ok": true,
  "data": [
    {
      "id": "board-uuid",
      "name": "Statutory Deliverables - FY 2026-27",
      "description": "Monthly filings and milestone tracker",
      "columns": [
        { "id": "col-1", "name": "Requested", "color": "amber" },
        { "id": "col-2", "name": "In Review", "color": "blue" },
        { "id": "col-3", "name": "Filed / Completed", "color": "emerald" }
      ]
    }
  ]
}
```

---

### 2. Portal Board Details & Tasks
- **Method**: `GET`
- **Path**: `/api/portal/boards/[boardId]`
- **Auth**: Client Portal Session
- **Source**: `src/app/api/portal/boards/[boardId]/route.ts`

Returns external-facing task cards, due dates, file download links, and customer-visible comments. Internal notes and internal assignee metrics are stripped.
