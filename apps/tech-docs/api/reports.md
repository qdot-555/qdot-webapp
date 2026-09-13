# Reports Engine API

The Reports Engine provides operational analytics, statutory audit trails, member utilization metrics, and customer billing summaries. All endpoints are scoped by the organization deep link identifier (`[identifier]`).

## Endpoints

### 1. Security & Entity Audit Trail
- **Method**: `GET`
- **Path**: `/api/org/[identifier]/reports/audit`
- **Auth**: Admin or Owner
- **Source**: `src/app/api/org/[identifier]/reports/audit/route.ts`

Returns chronological records of user logins, role changes, task deletions, credential reveals, and permission modifications.

#### Query Parameters
- `actorUserId` (optional UUID)
- `entityType` (e.g. `task`, `credential`, `organization`)
- `startDate`, `endDate`

---

### 2. Customers Analytics Report
- **Method**: `GET`
- **Path**: `/api/org/[identifier]/reports/customers`
- **Auth**: Required
- **Source**: `src/app/api/org/[identifier]/reports/customers/route.ts`

Aggregates active deliverable counts, overdue filings, and billable amounts per customer.

---

### 3. Team Members Utilization
- **Method**: `GET`
- **Path**: `/api/org/[identifier]/reports/members`
- **Auth**: Admin
- **Source**: `src/app/api/org/[identifier]/reports/members/route.ts`

Calculates time logged vs. total capacity, completion velocities, and active task loads.

---

### 4. Team Productivity & Velocity
- **Method**: `GET`
- **Path**: `/api/org/[identifier]/reports/productivity`
- **Auth**: Required
- **Source**: `src/app/api/org/[identifier]/reports/productivity/route.ts`

Lead time, cycle time, and milestone completion percentages grouped by week or month.

---

### 5. Tasks Completion & Export
- **Method**: `GET`
- **Path**: `/api/org/[identifier]/reports/tasks`
- **Auth**: Required
- **Source**: `src/app/api/org/[identifier]/reports/tasks/route.ts`

CSV or JSON export of tasks matching criteria (completed, overdue, priority, board).

---

### 6. Aggregated Worklog Report
- **Method**: `GET`
- **Path**: `/api/org/[identifier]/reports/worklog`
- **Auth**: Required
- **Source**: `src/app/api/org/[identifier]/reports/worklog/route.ts`

Time tracking entries grouped by member, board, and client for billing and payroll verification.
