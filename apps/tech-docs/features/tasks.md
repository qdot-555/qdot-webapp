# Task Management

Tasks are the core unit of work in TaskPilot. This guide covers creating, managing, and organizing tasks within Kanban boards.

## Overview

Each task in TaskPilot includes:
- **Title** - Brief description of the work
- **Description** - Detailed information (optional)
- **Priority** - Urgency level (Low, Medium, High, Urgent)
- **Assignee** - Team member responsible
- **Due Date** - Target completion date
- **Column** - Current workflow stage

## Task Properties

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `id` | UUID | Auto | Unique identifier |
| `title` | String | ✅ | Task name (1-200 chars) |
| `description` | String | ❌ | Detailed description |
| `priority` | Enum | ❌ | `low`, `medium`, `high`, `urgent` |
| `assignee_user_id` | UUID | ❌ | Assigned user |
| `due_date` | DateTime | ❌ | Target completion |
| `column_id` | UUID | ✅ | Current column |
| `board_id` | UUID | ✅ | Parent board |
| `workspace_id` | UUID | ✅ | Parent workspace |
| `position` | Integer | Auto | Order within column |

## User Workflows

### Creating a Task

1. Open a Kanban board
2. Click **"+ Add Task"** in the desired column
3. Fill in task details:
   - Title (required)
   - Description
   - Priority level
   - Assignee
   - Due date
4. Click **"Create"** to save

### Editing a Task

1. Click on any task card
2. Task detail modal opens
3. Edit any field
4. Changes auto-save or click "Save"

### Deleting a Task

1. Open task detail modal
2. Click **"Delete"** button
3. Confirm deletion
4. Task is permanently removed

### Moving Tasks

Tasks can be moved via:

1. **Drag and Drop** - Click and drag to another column
2. **Edit Modal** - Change the column field
3. **API** - Programmatically via `/api/tasks/move`

## Priority Levels

| Priority | Color | Use Case |
|----------|-------|----------|
| 🟢 **Low** | Green | Nice-to-have features |
| 🟡 **Medium** | Yellow | Standard work items |
| 🟠 **High** | Orange | Important deadlines |
| 🔴 **Urgent** | Red | Critical blockers |

## API Endpoints

### Create Task

```http
POST /api/tasks
Content-Type: application/json

{
  "title": "Implement login page",
  "description": "Create login form with validation",
  "priority": "high",
  "columnId": "col_123",
  "boardId": "board_456"
}
```

**Response:**
```json
{
  "ok": true,
  "task": {
    "id": "task_789",
    "title": "Implement login page",
    "description": "Create login form with validation",
    "priority": "high",
    "columnId": "col_123",
    "boardId": "board_456",
    "workspaceId": "ws_abc",
    "createdAt": "2025-01-15T10:00:00Z"
  }
}
```

### Get Task

```http
GET /api/tasks/:taskId
```

### Update Task

```http
PATCH /api/tasks/:taskId
Content-Type: application/json

{
  "title": "Updated title",
  "priority": "urgent"
}
```

### Delete Task

```http
DELETE /api/tasks/:taskId
```

### Move Task

```http
POST /api/tasks/move
Content-Type: application/json

{
  "taskId": "task_789",
  "targetColumnId": "col_456",
  "position": 0
}
```

## Validation

Task input is validated using Zod schemas:

```typescript
import { z } from "zod";

const CreateTaskSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  description: z.string().max(2000).optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  assigneeUserId: z.string().uuid().optional(),
  dueDate: z.string().datetime().optional(),
  columnId: z.string().uuid(),
  boardId: z.string().uuid(),
});
```

## Database Schema

```sql
CREATE TABLE tasks (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id),
    board_id            UUID NOT NULL REFERENCES boards(id),
    column_id           UUID NOT NULL REFERENCES columns(id),
    title               TEXT NOT NULL,
    description         TEXT,
    priority            priority_enum DEFAULT 'medium',
    assignee_user_id    UUID REFERENCES auth.users(id),
    due_date            TIMESTAMPTZ,
    position            INTEGER DEFAULT 0,
    created_at          TIMESTAMPTZ DEFAULT NOW(),
    updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- Index for workspace-scoped queries
CREATE INDEX idx_tasks_workspace ON tasks(workspace_id);
CREATE INDEX idx_tasks_board ON tasks(board_id);
CREATE INDEX idx_tasks_column ON tasks(column_id);
```

## Row-Level Security

Tasks are protected by RLS policies ensuring workspace isolation:

```sql
-- Users can only view tasks in their workspaces
CREATE POLICY tasks_select ON tasks
  FOR SELECT
  USING (has_workspace_access(workspace_id));

-- Members can create tasks
CREATE POLICY tasks_insert ON tasks
  FOR INSERT
  WITH CHECK (can_write_workspace(workspace_id));

-- Members can update tasks
CREATE POLICY tasks_update ON tasks
  FOR UPDATE
  USING (can_write_workspace(workspace_id));
```

## Error Handling

| Error | Status | Description |
|-------|--------|-------------|
| `Unauthorized` | 401 | Not logged in |
| `Forbidden` | 403 | No workspace access |
| `Not Found` | 404 | Task doesn't exist |
| `Validation Error` | 400 | Invalid input data |

## Conversation

Each task has one conversation thread (messages with optional file attachments). Mentions (`@`) notify members. History is kept on edit/delete. Conversation is not copied when a task or board is cloned.

See [API Reference](/technical/api) — Conversation API contract v1 — for the portable JSON contract (web + mobile).

## Best Practices

1. **Keep titles concise** - Under 100 characters
2. **Use descriptions** for detailed requirements
3. **Set realistic due dates** to track progress
4. **Assign ownership** for accountability
5. **Use priorities** consistently across team

## Related Documentation

- [Kanban Boards](/features/kanban-boards) - Board management
- [Workspaces](/features/workspaces) - Workspace context
- [API Reference](/api/tasks) - Full API docs

