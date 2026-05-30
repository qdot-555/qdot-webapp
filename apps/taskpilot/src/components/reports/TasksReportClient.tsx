"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ReportsFilterBar from "@/components/reports/ReportsFilterBar";
import ReportsKpiCards from "@/components/reports/ReportsKpiCards";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { REPORTS_DEFAULT_FILTERS } from "@/lib/reports/dashboard";
import { useTasksReport } from "@/lib/hooks";

const PRIORITY_COLORS = ["#22c55e", "#3b82f6", "#f59e0b", "#ef4444"];
const DUE_COLORS = ["#ef4444", "#f59e0b", "#64748b"];

export default function TasksReportClient({ orgId }: { orgId: string }) {
  const [filters, setFilters] = useState(REPORTS_DEFAULT_FILTERS);
  const query = useMemo(() => new URLSearchParams({ ...(filters.workspaceId ? { workspaceId: filters.workspaceId } : {}), ...(filters.boardId ? { boardId: filters.boardId } : {}), ...(filters.assigneeUserId ? { assigneeUserId: filters.assigneeUserId } : {}), ...(filters.customerId ? { customerId: filters.customerId } : {}), rangePreset: filters.rangePreset, granularity: filters.granularity }), [filters]);
  const { data, isLoading, error } = useTasksReport({ orgId, query });
  const report = data?.data;
  const kpis = report?.kpis;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-muted-foreground">Loading tasks report...</p>
      </div>
    );
  }

  if (error || !report || !kpis) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-destructive">
          {error instanceof Error ? error.message : "Could not load tasks report."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-tour="reports-tasks-content">
      <ReportsFilterBar filters={filters} onChange={setFilters} />
      <ReportsKpiCards
        items={[
          { label: "Open", value: kpis.totalOpen },
          { label: "Completed", value: kpis.totalCompleted },
          { label: "Overdue", value: kpis.overdue },
          { label: "Due next 7d", value: kpis.dueWithin7Days },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Priority distribution</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={report.priorityBreakdown} dataKey="value" nameKey="label" outerRadius={90}>
                  {report.priorityBreakdown.map((entry, idx) => (
                    <Cell key={entry.key} fill={PRIORITY_COLORS[idx % PRIORITY_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Due buckets</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.dueBucketBreakdown}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value">
                  {report.dueBucketBreakdown.map((entry, idx) => (
                    <Cell key={entry.key} fill={DUE_COLORS[idx % DUE_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Created vs completed trend</CardTitle>
        </CardHeader>
        <CardContent className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={report.trendSeries}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="bucketLabel" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Line dataKey="created" stroke="#3b82f6" strokeWidth={2} dot={false} />
              <Line dataKey="completed" stroke="#22c55e" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Task list</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Board</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Assignee</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.tasks.map((task) => (
                <TableRow key={task.id}>
                  <TableCell className="max-w-[320px] truncate">{task.title}</TableCell>
                  <TableCell>{task.boardName}</TableCell>
                  <TableCell className="capitalize">{task.priority}</TableCell>
                  <TableCell>{task.assigneeDisplayName ?? "Unassigned"}</TableCell>
                  <TableCell>{task.dueDate ? new Date(task.dueDate).toLocaleDateString() : "No due date"}</TableCell>
                  <TableCell>
                    {task.completedAt ? <Badge variant="secondary">Completed</Badge> : <Badge>Open</Badge>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
