# Reports & Analytics Pages

Executive dashboards, statutory audit trails, and member velocity analytics.

## Pages

### 1. `/reports`
- **Source**: `src/app/reports/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Report selector navigation cards.

---

### 2. `/reports/audit`
- **Source**: `src/app/reports/(org)/audit/page.tsx`
- **Access**: Admin only
- **Features**:
  - Filterable security event log (Credential reveals, role changes, deleted tasks).
  - Date range selector and CSV export.

---

### 3. `/reports/customers`
- **Source**: `src/app/reports/(org)/customers/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Customer activity, active task volumes, and completion timelines.

---

### 4. `/reports/members`
- **Source**: `src/app/reports/(org)/members/page.tsx`
- **Access**: Admin
- **Features**:
  - Team member performance, task turnaround times, and billable hours.

---

### 5. `/reports/productivity`
- **Source**: `src/app/reports/(org)/productivity/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Cumulative flow diagrams, cycle time distribution, and sprint burnup charts.

---

### 6. `/reports/tasks`
- **Source**: `src/app/reports/(org)/tasks/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Filterable master task list with batch export to Excel/CSV.

---

### 7. `/reports/worklog`
- **Source**: `src/app/reports/(org)/worklog/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Timesheet log entries grouped by project, date, and employee.
