# Tasks

A **task** is an individual work item inside a board column. Tasks hold customer links, rich-text descriptions, assignees (with handoff notes), conversations, file attachments, time estimates, worklogs, recurring schedules, subtasks, and partner collaborations.

---

## Create a task

![Create task slide-over sheet showing Title, Customers, Description, Repeat this task, Attachments, Status, Properties, and Estimates](/screenshots/task-create-sheet.png)

1. On any board, click **+ Add task** in the toolbar (or press `n`), or use a column's inline quick-add input.
2. Fill in the **Create task** form:

| Section / Field | What it does |
|---|---|
| **TITLE** *(required)* | Short name for the task. |
| **CUSTOMERS** | Link one or more customers from Customer Management using **Add customers**. |
| **DESCRIPTION** | Rich-text editor (`Bold`, `Italic`, `Bulleted list`, `Numbered list`) with `@` mention support for teammates and customers. |
| **Repeat this task** | Optional recurrence checkbox + frequency settings (daily/weekly/monthly/custom) to automatically recreate recurring tasks. |
| **ATTACHMENTS → Attach files** | Upload supporting documents when creating the task. *(Stored in TaskPilot storage or connected Google Drive.)* |
| **STATUS** | Select which board column the task starts in (e.g. `To Do`, `In Progress`, `Review`, `Done`). |
| **PROPERTIES → Priority** | Choose `Low`, `Medium`, `High`, or `Urgent`. |
| **PROPERTIES → Assignees** | Assign up to **5 team members** as co-owners. |
| **PROPERTIES → Due date** | Set the target completion date (`dd-mm-yyyy`). |
| **ESTIMATES → Original / Remaining** | Enter expected effort (e.g. `8h`, `4h`). |

3. Click **Create task** to save, or **Cancel** to discard.

---

## Task detail view (Sheet & Full Window)

Clicking any card on a board opens the **Task detail sheet** over the board (`/board/[boardId]?task=[taskId]`). Clicking **Full window** in the header expands it to the full-page view (`/board/[boardId]?task=[taskId]&view=full` or `/tasks/[taskId]`).

![Task detail slide-over sheet showing header actions, Overview tabs, Customer card, Conversation, Status picker, File Explorer, and Estimates](/screenshots/task-detail-sheet.png)

### Header & footer buttons

| Button | What it does |
|---|---|
| **Edit title** (pencil icon) | Edits the task title inline. |
| **Collaborate** | Opens partner organization collaboration / delegation controls (for Owners/Admins). See [Collaboration](/using/collaboration). |
| **Copy link** | Copies the direct URL to this task to your clipboard. |
| **Full window / Back to board** | Switches between the slide-over sheet and full-window view. |
| **Close (`×`)** | Closes the task sheet. |
| **More actions (`⋯`)** *(bottom left)* | Opens **Duplicate** (clone task with options), **Move to board…** (relocate to another board), and **Delete** (with confirmation dialog). |
| **Move to board** *(when visible)* | Moves the task to another board in the workspace. |
| **Cancel / Save** | Discards unsaved property/description edits or saves them. |

### Full-window view (`/tasks/[taskId]`)

![Full-window task detail view with Back to board toggle, Overview/Time/Activity/Escalate tabs, and full sidebar](/screenshots/task-detail-full.png)

---

## Tabs inside a task

| Tab | What it shows |
|---|---|
| **Overview** | Customers (with **View details** link and phone QR), **Description**, **Subtasks**, **Conversation** (messages + `@mentions` + file attachments), **Attachments**, and right-hand **Status**, **Properties**, **File Explorer**, and **Estimates** controls. |
| **Time** | **Worklog** panel to log time spent (e.g. `1h 30m`), review existing entries, and track logged vs estimated hours. *(You can also click **Log time** directly in the right sidebar.)* |
| **Activity** | Chronological history of status moves, edits, and **Delegation history** (who assigned/removed whom and why). |
| **Escalate** | Escalation panel to flag blockers or escalate tasks to leads/partners. |

---

## Updating, moving, duplicating & deleting tasks

- **Update fields:** Change **Title**, **Customers**, **Description**, **Priority**, **Due date**, or **Estimates** and click **Save**.
- **Move status:** Click any allowed column button under **STATUS** (columns blocked by [Move rules](/using/boards#board-settings-task-creation-move-rules) appear disabled with the notice `"Only allowed next statuses can be selected"`), or drag the card on the board.
- **Assign / Delegate with handoff note:** When adding an assignee to an existing task via **Assignees**, TaskPilot prompts for a short **handoff note** (and optional files) recorded in **Activity**. Removing an assignee applies immediately.
- **Browse customer files:** Click **File Explorer → Browse files** in the right sidebar to jump straight to that customer's files for the task.
- **Duplicate:** Open **More actions (`⋯`) → Duplicate**, choose what to include (e.g. attachments/subtasks — conversation is never copied), and confirm.
- **Delete:** Open **More actions (`⋯`) → Delete** and confirm. Deletion permanently removes the task from the workspace.

---

## Task visibility by role

| Role | What tasks they see |
|---|---|
| **Owner** / **Admin** | Every task on boards in the workspace, including unassigned tasks. |
| **Member** / **Viewer** | Only tasks where they are one of the **assignees** (up to 5 per task). The board's Assignee filter is hidden for them. |

## Related guides

- [Boards & columns](/using/boards) — Columns, filters, density, and move rules
- [Collaboration](/using/collaboration) — Delegate tasks across organizations
- [Files](/using/files) — Browse task and customer files by financial year
