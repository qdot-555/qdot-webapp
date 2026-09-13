# Boards & Workflow Pages

The Kanban board system provides drag-and-drop task manipulation, multi-column workflows, WIP limits, and custom automation transition rules.

## Pages

### 1. `/board`
- **Source**: `src/app/board/page.tsx`
- **Layout**: `src/app/board/layout.tsx`
- **Access**: Authenticated
- **Features**:
  - Grid view of all boards in active workspace.
  - Displays task counts, column summaries, and activity timestamps.
  - Board creation and clone modal triggers.

---

### 2. `/board/[boardId]`
- **Source**: `src/app/board/[boardId]/page.tsx`
- **Access**: Authenticated
- **Component**: `BoardClient.tsx` powered by `@dnd-kit/core` and `@dnd-kit/sortable`.
- **Features**:
  - Smooth horizontal board scrolling with sticky headers.
  - Drag-and-drop task movement between columns with optimistic UI updates.
  - Column color coding (Backlog, In Progress, Review, Completed).
  - Quick task creation from column footers.
  - Filter bar: filter by assignee, priority, customer, or search query.
  - Deep link opening of task detail sheet via `?taskId=<uuid>`.

---

### 3. `/board/[boardId]/workflow`
- **Source**: `src/app/board/[boardId]/workflow/page.tsx`
- **Access**: Workspace Admin
- **Features**:
  - Visual transition matrix: define which columns can transition to which target columns.
  - Mandatory checklist enforcement: require subtasks or attachments before transitioning to "Done".
  - Auto-assignment rules on column entry.
