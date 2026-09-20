# Dashboard

The **Dashboard** is your mission control center in TaskPilot. It brings together high-priority tasks, deadlines, and team workload into a single view so you know exactly what needs attention the moment you sign in.

## Opening the dashboard

- Click the **app drawer** (grid icon in the top header) and choose **Dashboard**.
- Or click **Home** in the left sidebar navigation.

---

## Key sections of the dashboard

The dashboard organizes your work into intuitive visual blocks designed for immediate action:

### 1. Summary metric cards
At the top of the screen, you will find high-level counter cards:
- **Overdue Tasks**: Highlights tasks that have passed their due date without being marked done.
- **Due Today / Soon**: Tasks scheduled for completion today or within the next 48 hours.
- **Unassigned Work**: Tasks on active boards that currently have no designated owner (visible to Admins and Owners).
- **Completed Recently**: Shows team momentum and throughput over the past week.

Clicking any summary card filters your view directly to those specific tasks.

### 2. Task ribbons & quick lists
Below the summary cards, tasks are arranged into convenient horizontal ribbons:
- **My Queue**: Tasks assigned directly to you, sorted by urgency and due date.
- **Needs Attention**: Blocked or overdue items requiring an immediate update or delegation.
- **Recently Updated**: Tasks with recent comments, mentions, or status changes.

Click any task card in a ribbon to open the full Jira-style task panel, where you can read comments, update statuses, or log time.

### 3. Quick action shortcuts
Use the quick action buttons to jump straight into common workflows:
- **+ New Task**: Create a task instantly without opening a specific board first.
- **Jump to Board**: Quick dropdown selector to navigate directly to any project board.
- **File Explorer**: Quick link to view recent customer files and documents.

---

## Workspace & role visibility

What appears on your dashboard automatically adjusts based on your active workspace and role:

- **Personal Workspace**: Shows only your private boards and tasks. No team metrics or unassigned buckets are shown.
- **Organization — Owner / Admin**: Displays team-wide statistics, unassigned tasks across all boards, and branch activity.
- **Organization — Member / Viewer**: Focused strictly on the tasks you are assigned to. Peer tasks and unassigned company items remain hidden to keep your dashboard clean and focused.

---

## Ask TaskPilot

On the **dashboard**, use the ask box to get help or confirm-gated actions (create a board, invite someone, etc.). That is the primary Ask experience.

## Messages

The **Messages** button (bottom-right, MessageCircle icon — drag it anywhere) opens people chat:

- **Internal** — 1:1 with a teammate
- **Customer** — support thread with a portal-linked customer (amber badge)
- **Group** — named chat with multiple teammates

Customers use the same button on the **portal** to reply to support threads (they cannot start new ones).

Task comments stay on the task sheet — Messages is for org conversations, not task threads.

Kill switch: `NEXT_PUBLIC_ORG_CHAT=0` (does not disable the dashboard ask box).

---

## Related guides

- [Boards & columns](/using/boards) — Dive into visual Kanban workflow boards
- [Tasks](/using/tasks) — Learn how to prioritize, delegate, and log work on tasks
- [Workload](/using/workload) — See immediate team balance and capacity
- [Reports](/using/reports) — Track long-term team productivity and metrics
