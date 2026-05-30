"use client";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ReportsFilterBar from "@/components/reports/ReportsFilterBar";
import ReportsKpiCards from "@/components/reports/ReportsKpiCards";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { REPORTS_DEFAULT_FILTERS } from "@/lib/reports/dashboard";
import { useWorklogReport } from "@/lib/hooks";

export default function WorklogReportClient({ orgId }: { orgId: string }) {
  const [filters, setFilters] = useState(REPORTS_DEFAULT_FILTERS);
  const query = useMemo(() => new URLSearchParams({ ...(filters.workspaceId ? { workspaceId: filters.workspaceId } : {}), ...(filters.boardId ? { boardId: filters.boardId } : {}), ...(filters.customerId ? { customerId: filters.customerId } : {}), rangePreset: filters.rangePreset, granularity: filters.granularity }), [filters]);
  const { data, isLoading, error } = useWorklogReport({ orgId, query });
  const report = data?.data;
  const s = report?.summary;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-muted-foreground">Loading worklog report...</p>
      </div>
    );
  }

  if (error || !report || !s) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-destructive">
          {error instanceof Error ? error.message : "Could not load worklog report."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-tour="reports-worklog-content">
      <ReportsFilterBar filters={filters} onChange={setFilters} />
      <ReportsKpiCards items={[{ label: "Total mins", value: s.totalLoggedMinutes }, { label: "Entries", value: s.worklogCount }, { label: "Tasks", value: s.taskCountWithLoggedTime }, { label: "Avg mins/entry", value: s.averageMinutesPerEntry }]} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Top contributors</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.assignees}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="displayName" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="loggedMinutes" fill="#3b82f6" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Time trend</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={report.trendSeries}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="bucketLabel" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Line dataKey="loggedMinutes" stroke="#22c55e" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Top tasks by logged time</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Task</TableHead>
                <TableHead>Board</TableHead>
                <TableHead>Minutes</TableHead>
                <TableHead>Entries</TableHead>
                <TableHead>Last logged</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.topTasks.map((row) => (
                <TableRow key={row.taskId}>
                  <TableCell className="max-w-[360px] truncate">{row.taskTitle}</TableCell>
                  <TableCell>{row.boardName}</TableCell>
                  <TableCell>{row.loggedMinutes}</TableCell>
                  <TableCell>{row.worklogCount}</TableCell>
                  <TableCell>{row.lastLoggedAt ? new Date(row.lastLoggedAt).toLocaleString() : "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
