# Team Workload

**Team workload** (`/reports/team-workload`; legacy `/dashboard/workload` and `/settings/workload` redirect here) gives managers and team members a live view of active task load, overdue items, unassigned work, and capacity utilization across boards.

![Team Workload dashboard showing scope summary, filters, and counting rules](/screenshots/workload.png)

---

## Open Team workload

- Open **Apps → Workload** (`/reports/team-workload`), **Reports → Team workload**, or **Organization Settings → Insights → Team workload**.

---

## Filters & header actions

| Control | What it does |
|---|---|
| **Refresh data** | Re-fetches the latest task and capacity counts from the server. |
| **Reset** | Clears all active filters back to workspace defaults. |
| **Search assignees** | Filters the member list and charts by assignee name. |
| **Board** | Narrows counts to **All boards** or one specific board. |
| **Assignee** | Filters to **Everyone**, a specific member, or unassigned work. |
| **Priority** | Filters by **All priorities**, `Low`, `Medium`, `High`, or `Urgent`. |
| **Trend range** | Adjusts the lookback window (`Last 30d`, etc.). |
| **Trend** | Switches chart granularity (`Daily`, etc.). |
| **Show people with zero tasks** | Includes team members who currently have 0 assigned tasks. |
| **Include completed tasks in scope** | Includes tasks in `Done` columns alongside active open tasks. |

---

## Dashboard sections

| Section | What it shows |
|---|---|
| **Summary tiles** | **Assigned now**, **Overdue**, **Due next 7 days**, **Unassigned**, **High + urgent**, and **Overloaded members** (with average utilization %). |
| **Analytics tabs (`Overview`, `Trend`, `Capacity`)** | Visualizes **Workload distribution**, **Urgency mix**, **Priority mix**, **Fast insights**, and **Highlighted tasks**. |
| **Time Reporting** | Summarizes logged hours within the filtered scope. |
| **Workload assignee analysis table** | Shows each member's status (`Overloaded`, `Balanced`, etc.), utilization percentage vs slot capacity (e.g., `30 / 12`), total tasks, overdue count, and high/urgent count. Click a member or task drilldown to jump straight to the underlying tasks and reassign or reprioritize on the board. |

> [!NOTE]
> Due buckets use **UTC day boundaries** (`Overdue` = before today `00:00 UTC`; `Due in next 7 days` = today through the next 7 UTC days). Capacity uses each member's persisted task-slot profile.

## Related guides

- [Reports](/using/reports) — Explore all 7 organization reports
- [Tasks](/using/tasks) — Reassign tasks or update due dates
- [Team & roles](/using/team-and-roles) — Member roles and permissions
