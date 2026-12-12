# Reports

**Reports** (`/reports`) provides organization-wide analytics across workload, task volume, logged time, throughput, audit activity, customers, and team members.

![Reports hub showing all 7 report cards and left navigation](/screenshots/reports.png)

---

## Who can see which reports

| Role | Available reports |
|---|---|
| **Owner** / **Admin** | All 7 reports (`Team workload`, `Tasks`, `Worklog`, `Productivity`, `Audit`, `Customers`, `Members`). |
| **Member** / **Viewer** | **Team workload** (scoped to their access). |

---

## Report filters (shared across reports)

Each report below provides top filter controls so you can slice metrics without leaving the page:
- **Time range** (`Last 30d`, etc.)
- **Workspace ID**, **Board ID**, **Assignee/User ID**, and **Customer ID** inputs (filtering down to a specific workspace, board, person, or client).

---

## 1. Team workload (`/reports/team-workload`)

See [Team Workload](/using/workload) for full details on filters, capacity utilization, overdue buckets, and assignee drilldowns.

---

## 2. Tasks (`/reports/tasks`)

![Tasks report showing Open, Completed, Overdue, Due next 7d, Priority distribution, Due buckets, and trend charts](/screenshots/reports-tasks.png)

Tracks overall task volume and deadlines:
- **Summary cards:** `Open`, `Completed`, `Overdue`, `Due next 7d`.
- **Charts:** `Priority distribution` (pie chart), `Due buckets` (bar chart), and `Created vs completed trend`.
- **Task list table:** Lists matching tasks (up to 100 rows) for quick inspection.

---

## 3. Worklog (`/reports/worklog`)

![Worklog report showing Total mins, Entries, Tasks, Avg mins/entry, Top contributors, and Time trend](/screenshots/reports-worklog.png)

Summarizes time logged across tasks:
- **Summary cards:** `Total mins`, `Entries`, `Tasks`, `Avg mins/entry`.
- **Charts & tables:** `Top contributors`, `Time trend`, and `Top tasks by logged time` (`Task`, `Board`, `Minutes`, `Entries`, `Last logged`).

---

## 4. Productivity (`/reports/productivity`)

![Productivity report showing Created, Completed, Avg cycle time, Throughput trend, and Completed by assignee](/screenshots/reports-productivity.png)

Measures team throughput and completion cycle times:
- **Summary cards:** `Created`, `Completed`, `Avg cycle (h)`.
- **Charts & table:** `Throughput trend`, `Completed by assignee`, and `Assignee productivity` (`Created`, `Completed`, `Avg cycle (h)`).

---

## 5. Audit (`/reports/audit`)

![Audit report showing event totals, Actions chart, Top actors chart, and Audit events table](/screenshots/reports-audit.png)

Provides an organization activity trail:
- **Summary cards:** `Rows`, `Total`, `Actions`, `Actors`.
- **Charts & table:** `Actions` volume breakdown (e.g., `member.invited`, `task.created`), `Top actors`, and `Audit events` log (`When`, `Actor`, `Action`, `Entity`, `Entity ID`).

---

## 6. Customers (`/reports/customers`)

![Customers report showing customer count, Open/Completed tasks, Open tasks by customer chart, and Customer summary table](/screenshots/reports-customers.png)

Groups work and logged effort by client:
- **Summary cards:** `Customers`, `Open tasks`, `Completed tasks`.
- **Chart & table:** `Open tasks by customer` and `Customer summary` (`Customer`, `Company`, `Open`, `Completed`, `Overdue`, `Logged mins`).

---

## 7. Members (`/reports/members`)

![Members report showing member counts, Open/Completed assigned tasks, chart, and Member summary table](/screenshots/reports-members.png)

Compares task load and completions per organization member:
- **Summary cards:** `Members`, `Open assigned`, `Completed assigned`.
- **Chart & table:** `Assigned open tasks by member` and `Member summary` (`Name`, `Role`, `Status`, `Branches`, `Open`, `Completed`, `Logged mins`).

## Related guides

- [Workload](/using/workload) — Detailed guide to Team Workload
- [Tasks](/using/tasks) — Logging worklog time on tasks
- [Customers](/using/customers) — Linking tasks to customers
