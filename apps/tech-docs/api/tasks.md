# Tasks & Conversation API v1

The Tasks API provides full task lifecycle management, drag-and-drop ordering, multi-assignee assignment, conversation messaging, attachments, worklog tracking, and delegations.

## Endpoints

### 1. List Tasks
- **Method**: `GET`
- **Path**: `/api/tasks`
- **Auth**: Required
- **Source**: `src/app/api/tasks/route.ts`

#### Query Parameters
- `boardId` (optional UUID)
- `columnId` (optional UUID)
- `customerId` (optional UUID)
- `assigneeId` (optional UUID)
- `priority` (optional enum: `low`, `medium`, `high`, `urgent`)
- `status` (optional)

---

### 2. Create Task
- **Method**: `POST`
- **Path**: `/api/tasks`
- **Auth**: Required
- **Source**: `src/app/api/tasks/route.ts`

#### Request
```json
{
  "boardId": "board-uuid",
  "columnId": "column-uuid",
  "title": "File Q2 Income Tax Return",
  "description": "<p>Prepare computation and file ITR-6.</p>",
  "priority": "high",
  "dueDate": "2026-10-15T18:30:00.000Z",
  "customerId": "customer-uuid",
  "assigneeUserIds": ["user-uuid-1", "user-uuid-2"]
}
```

---

### 3. Task Details, Update & Delete
- **Method**: `GET, PATCH, DELETE`
- **Path**: `/api/tasks/[taskId]`
- **Auth**: Required
- **Source**: `src/app/api/tasks/[taskId]/route.ts`

---

### 4. Move Task (Drag-and-Drop)
- **Method**: `POST`
- **Path**: `/api/tasks/move`
- **Auth**: Required
- **Source**: `src/app/api/tasks/move/route.ts`

Updates a task's column and position relative to siblings using integer spacing (e.g. 1000, 2000).

#### Request
```json
{
  "taskId": "task-uuid",
  "targetColumnId": "column-uuid",
  "newPosition": 3000
}
```

---

### 5. Clone Task
- **Method**: `POST`
- **Path**: `/api/tasks/[taskId]/clone`
- **Auth**: Required
- **Source**: `src/app/api/tasks/[taskId]/clone/route.ts`

---

### 6. Relocate Task
- **Method**: `POST`
- **Path**: `/api/tasks/[taskId]/relocate`
- **Auth**: Required
- **Source**: `src/app/api/tasks/[taskId]/relocate/route.ts`

Transfers a task to a different Kanban board or customer account with column mapping.

---

### 7. Conversation API v1 (Messages & Threads)
- **Endpoints**:
  - `GET /api/tasks/[taskId]/conversation/messages` — List messages with keyset pagination (`limit`, `before`, `after`, `updatedSince`).
  - `POST /api/tasks/[taskId]/conversation/messages` — Post message with rich HTML body and attachment tokens.
  - `PATCH /api/tasks/[taskId]/conversation/messages/[messageId]` — Edit message text (Author only).
  - `DELETE /api/tasks/[taskId]/conversation/messages/[messageId]` — Remove message.
  - `GET /api/tasks/[taskId]/conversation/messages/[messageId]/history` — Message revision log.
  - `POST /api/tasks/[taskId]/conversation/upload` — Upload attachment to staging (`multipart/form-data`).
  - `GET /api/tasks/[taskId]/conversation/attachments/[attachmentId]` — Download/preview attachment.
  - `DELETE /api/tasks/[taskId]/conversation/attachments/[attachmentId]` — Delete attachment.

---

### 8. Worklogs (Time Tracking)
- **Endpoints**:
  - `GET /api/tasks/[taskId]/worklogs` — List logged time entries.
  - `POST /api/tasks/[taskId]/worklogs` — Record hours worked with description and date.
  - `PATCH /api/tasks/[taskId]/worklogs/[worklogId]` — Edit worklog entry.
  - `DELETE /api/tasks/[taskId]/worklogs/[worklogId]` — Remove worklog entry.
- **Source**: `src/app/api/tasks/[taskId]/worklogs/route.ts`

---

### 9. Task Delegations & Handover History
- **Endpoints**:
  - `GET /api/tasks/[taskId]/delegation-history` — Audit trail of previous assignees, handover notes, and delegation reasons.
  - `POST /api/tasks/[taskId]/delegation-upload` — Upload delegation document or evidence.
  - `GET /api/tasks/[taskId]/delegation-attachments/[attachmentId]` — Download delegation file.
  - `DELETE /api/tasks/[taskId]/delegation-attachments/[attachmentId]` — Delete delegation file.

---

### 10. Description History & Attachments
- **Endpoints**:
  - `GET /api/tasks/[taskId]/description-history` — View rich text description version history.
  - `POST /api/tasks/[taskId]/description-upload` — Upload image or document embedded in description.
  - `GET /api/tasks/[taskId]/description-attachments/[attachmentId]` — Access description attachment.
  - `DELETE /api/tasks/[taskId]/description-attachments/[attachmentId]` — Delete description attachment.
