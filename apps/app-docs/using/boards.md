# Boards & Columns

**Task Bucket** (`/board` and `/board/[boardId]`) is TaskPilot's Kanban board workspace. Each board contains workflow **columns** (stages) and **task cards** that move across columns according to your board's move rules.

![Task Bucket Kanban board showing toolbar controls, workflow columns, priority dots, overdue badges, and time tracking](/screenshots/boards.png)

---

## Navigating to boards

- Open **Apps → Task Bucket** (`/board`), which automatically opens your first available board (`/board/[boardId]`), or pick a board from **Workspace Boards** on the [Dashboard](/using/dashboard).
- If your workspace has no boards yet, `/board` shows an empty state where owners/admins can create the first board.

---

## Board toolbar & every button explained

| Control | Where it is | What it does |
|---|---|---|
| **Board switcher dropdown** (`My Board is Updated ▾`) | Top left | Lists all boards in the workspace so you can switch boards, create a new board, or jump directly to another board's settings. |
| **+ Add task** | Top left | Opens the [Create task slide-over sheet](/using/tasks#create-a-task) (`n` keyboard shortcut). |
| **Search title or description…** | Right toolbar | Filters cards on the current board in real time (`/` keyboard shortcut; click `×` to clear). |
| **Filters** | Right toolbar | Opens the filter popover to narrow cards by **Assignee** (`All`, `Unassigned`, or a specific member — hidden for Members/Viewers), **Priority** (`Low`, `Medium`, `High`, `Urgent`), **Customer**, and **Due date**. Shows an active-filter badge count and dismissible filter chips below the toolbar. |
| **Compact / Comfortable** toggle | Right toolbar | Switches task cards between compact (title + key indicators) and comfortable (expanded details, customer, description snippet, estimates) density. |
| **Board menu (`⋯`)** | Far right | Opens board-level actions (see below). |

### Board menu (`⋯`)

| Menu item | Who sees it | What it does |
|---|---|---|
| **Rename board** | Owners / Admins | Lets you edit the board title inline. |
| **Duplicate board** | Owners / Admins | Opens the Duplicate Board dialog to clone columns, workflow move rules, and optionally tasks into a new board. |
| **Board settings** | Owners / Admins | Opens the [Board Settings sheet](#board-settings-task-creation-move-rules) (`/board/[boardId]?settings=move-rules`). |
| **Add column** | Editors | Adds a new workflow column to the right side of the board. |

---

## Columns & task cards

### Working with columns
- **Add column:** Click **+ Add Column** at the far right of the board or **Board menu (`⋯`) → Add column**, enter a name, and save.
- **Column menu (`⋯` on a column header):** Sort tasks inside that column (by due date, priority, assignee, customer, or manual order), rename the column, toggle inline quick-add, or delete the column. *(The last To Do or Done column cannot be deleted.)*
- **Empty board state:** When a board has no tasks yet, each column lets you type a title inline or click **+ Add task** to open the full form.

![Empty Kanban board state showing To Do, In Progress, Done, and Review columns](/screenshots/boards-empty.png)

### Moving tasks between columns
1. **Drag and drop:** Click and hold any task card, drag it to the target column, and release.
2. **From task details:** Open the task and click a status column button under **STATUS**.
3. If **Move rules** are enabled on the board, disallowed target columns are blocked on drag and disabled in the task status picker with a hint.

---

## Board settings (`Task creation` & `Move rules`)

![Board settings slide-over sheet showing Board name, Duplicate, Task creation / Move rules tabs, workflow transition matrix, and Delete board](/screenshots/board-settings.png)

Open **Board menu (`⋯`) → Board settings** (legacy `/board/[boardId]/workflow` redirects here):

| Section / Control | What it does |
|---|---|
| **Board name** | Rename the board directly from the settings header. |
| **Duplicate** (top right) | Opens the Duplicate Board dialog to copy this board's setup. |
| **Task creation** tab | Choose how tasks are added (`inline_and_dialog`, inline only, or dialog only) and toggle per-column quick-add availability. |
| **Move rules** tab | Configure **Allowed moves** from each source column to target columns. Leave all boxes unchecked to allow every move, or use **Allow all** / **Clear all** and per-column checkboxes to enforce an exact workflow (e.g., `In Progress → Review → Done`). |
| **Danger zone → Delete board** | Permanently removes the board, its columns, tasks, and related data after typing the exact board name to confirm. |
| **Discard changes / Save settings** | Footer buttons to revert unsaved workflow changes or save them. |

---

## Related guides

- [Tasks](/using/tasks) — Task fields, assignees, handoff notes, conversation, attachments, and worklog
- [Workload](/using/workload) — Review team capacity across boards
- [Collaboration](/using/collaboration) — Delegate tasks to partner organizations
