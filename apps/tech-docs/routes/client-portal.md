# Client Portal Pages

Isolated deliverable viewer for external clients, ensuring zero exposure to internal internal discussions or unassigned tasks.

## Pages

### 1. `/portal`
- **Source**: `src/app/portal/page.tsx`
- **Access**: Client Portal Session
- **Features**:
  - Client welcome view displaying active filing milestones and contract deliverables.

---

### 2. `/portal/board/[boardId]`
- **Source**: `src/app/portal/board/[boardId]/page.tsx`
- **Access**: Client Portal Session
- **Features**:
  - External Kanban board displaying shared deliverables in simplified stages (Requested, In Progress, Delivered).
  - Download deliverable files.
  - Leave comments for the accounting/legal team.

---

### 3. `/invite-customer-portal`
- **Source**: `src/app/invite-customer-portal/page.tsx`
- **Access**: Public with Token
- **Features**:
  - Single-use invite redemption page allowing customer contacts to set up credentials and enter their portal.
