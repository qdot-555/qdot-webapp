# Dashboard & Workload Pages

The operational command center providing real-time team metrics, urgent deliverables, and capacity allocation.

## Pages

### 1. `/dashboard`
- **Source**: `src/app/dashboard/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Greeting header with active workspace indicator.
  - KPI metric cards: Open Tasks, Overdue Tasks, Tasks Due Today, and Monthly Completion Rate.
  - Urgent Tasks widget with direct navigation.
  - Embedded AI documentation assistant search box.
  - Activity feed of recent team comments and task moves.

---

### 2. `/dashboard/workload`
- **Source**: `src/app/dashboard/workload/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Capacity vs. allocated hours visual comparison chart.
  - Per-member workload bars color-coded for under-allocated (<60%), balanced (60-90%), and over-allocated (>90%).
  - Multi-assignee task distribution analysis.

---

### 3. `/reports/team-workload`
- **Source**: `src/app/reports/team-workload/page.tsx`
- **Access**: Workspace Admin / Manager
- **Features**:
  - Detailed organizational workload report across all branch offices and departments.
