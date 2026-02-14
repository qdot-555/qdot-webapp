# Kanban Boards

TaskPilot features intuitive Kanban boards with drag-and-drop functionality for visual task management. Boards help teams organize work into customizable columns representing workflow stages.

## Overview

Kanban boards provide:
- **Visual workflow** with customizable columns
- **Drag-and-drop** task movement between columns
- **Real-time updates** for team collaboration
- **Color-coded columns** for easy status identification

## Board Structure

```
Board
├── Column 1 (e.g., "To Do")
│   ├── Task A
│   └── Task B
├── Column 2 (e.g., "In Progress")
│   └── Task C
└── Column 3 (e.g., "Done")
    ├── Task D
    └── Task E
```

## User Workflows

### Viewing a Board

1. Navigate to `/board` to see all boards
2. Click on a board to open it
3. View tasks organized by columns
4. Tasks display title and can be clicked for details

### Creating Tasks

1. Click the **"+ Add Task"** button on any column
2. Enter task title and details
3. Set priority, assignee, and due date (optional)
4. Click "Create" to add the task

### Moving Tasks (Drag & Drop)

TaskPilot uses `@dnd-kit` for smooth drag-and-drop:

1. Click and hold a task card
2. Drag to the desired column
3. Release to drop the task
4. Task position is automatically saved

## Visual Design

### Column Color Coding

Columns use color coding to indicate workflow stage:

| Position | Color | Typical Use |
|----------|-------|-------------|
| First column | Slate/Gray | Backlog, To Do |
| Middle columns | Blue | In Progress, Review |
| Last column | Green | Done, Complete |

### Task Cards

Each task card displays:
- Task title
- Visual drag handle
- Hover effects for interactivity
- Optional: priority badge, assignee avatar

## Technical Implementation

### Drag-and-Drop Library

TaskPilot uses `@dnd-kit` for drag-and-drop functionality:

```typescript
import {
  DndContext,
  closestCenter,
  useSensor,
  useSensors,
  PointerSensor,
  KeyboardSensor,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
```

**Why @dnd-kit?**
- Modern, actively maintained
- Excellent TypeScript support
- Touch device and keyboard support
- Better customization than alternatives
- Replaced deprecated `react-beautiful-dnd`

### Board Client Component

The main board component (`BoardClient.tsx`) handles:

```typescript
// Sensor configuration for mouse/touch input
const sensors = useSensors(
  useSensor(PointerSensor, {
    activationConstraint: { distance: 8 }
  }),
  useSensor(KeyboardSensor, {
    coordinateGetter: sortableKeyboardCoordinates,
  })
);

// Drag end handler
const onDragEnd = async (event: DragEndEvent) => {
  const { active, over } = event;
  if (!over || active.id === over.id) return;
  
  // Update local state optimistically
  // Persist to server via API
  await moveTask(active.id, over.id, newColumnId);
};
```

### Sortable Task Cards

Individual task cards use the sortable hook:

```typescript
function TaskCard({ id, title }: TaskCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      {title}
    </div>
  );
}
```

## API Endpoints

### Get Board with Tasks

```http
GET /api/boards/:boardId
```

**Response:**
```json
{
  "ok": true,
  "board": {
    "id": "board_123",
    "name": "Sprint 1",
    "columns": [
      { "id": "col_1", "name": "To Do", "position": 0 },
      { "id": "col_2", "name": "In Progress", "position": 1 },
      { "id": "col_3", "name": "Done", "position": 2 }
    ],
    "tasks": [
      { "id": "task_1", "title": "Task A", "columnId": "col_1" },
      { "id": "task_2", "title": "Task B", "columnId": "col_2" }
    ]
  }
}
```

### Move Task

```http
POST /api/tasks/move
Content-Type: application/json

{
  "taskId": "task_123",
  "targetColumnId": "col_2",
  "position": 0
}
```

**Response:**
```json
{
  "ok": true,
  "task": {
    "id": "task_123",
    "columnId": "col_2",
    "position": 0
  }
}
```

## Database Schema

### Boards Table

```sql
CREATE TABLE boards (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id),
    name            TEXT NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);
```

### Columns Table

```sql
CREATE TABLE columns (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    board_id    UUID NOT NULL REFERENCES boards(id),
    name        TEXT NOT NULL,
    position    INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);
```

## Keyboard Accessibility

Kanban boards support keyboard navigation:

| Key | Action |
|-----|--------|
| `Tab` | Navigate between tasks |
| `Enter` | Select/activate task |
| `Space` | Pick up/drop task |
| `Arrow keys` | Move task in direction |
| `Escape` | Cancel drag operation |

## Performance Considerations

- **Optimistic updates**: UI updates immediately, syncs with server
- **Virtualization**: For boards with many tasks
- **Debounced saves**: Multiple rapid moves batched

## Related Documentation

- [Task Management](/features/tasks) - Task CRUD operations
- [API Reference](/api/tasks) - Task API endpoints
- [Technical Overview](https://github.com/your-org/task-management/blob/main/apps/taskpilot/docs/TECHNICAL_OVERVIEW.md) - Architecture
```

