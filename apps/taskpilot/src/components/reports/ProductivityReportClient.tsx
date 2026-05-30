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
import { useProductivityReport } from "@/lib/hooks";

export default function ProductivityReportClient({ orgId }: { orgId: string }) {
  const [filters, setFilters] = useState(REPORTS_DEFAULT_FILTERS);
  const query = useMemo(() => new URLSearchParams({ ...(filters.workspaceId ? { workspaceId: filters.workspaceId } : {}), ...(filters.boardId ? { boardId: filters.boardId } : {}), rangePreset: filters.rangePreset, granularity: filters.granularity }), [filters]);
  const { data, isLoading, error } = useProductivityReport({ orgId, query });
  const report = data?.data;
  const s = report?.summary;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-muted-foreground">Loading productivity report...</p>
      </div>
    );
  }

  if (error || !report || !s) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-destructive">
          {error instanceof Error ? error.message : "Could not load productivity report."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-tour="reports-productivity-content">
      <ReportsFilterBar filters={filters} onChange={setFilters} />
      <ReportsKpiCards items={[{ label: "Created", value: s.createdInRange }, { label: "Completed", value: s.completedInRange }, { label: "Avg cycle (h)", value: s.avgCycleTimeHours ?? 0 }]} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Throughput trend</CardTitle></CardHeader>
          <CardContent className="h-72">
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
          <CardHeader><CardTitle>Completed by assignee</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.byAssignee}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="displayName" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="completedInRange" fill="#22c55e" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Assignee productivity</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Assignee</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Completed</TableHead>
                <TableHead>Avg cycle (h)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.byAssignee.map((row) => (
                <TableRow key={row.userId}>
                  <TableCell>{row.displayName ?? "Unknown"}</TableCell>
                  <TableCell>{row.createdInRange}</TableCell>
                  <TableCell>{row.completedInRange}</TableCell>
                  <TableCell>{row.avgCycleTimeHours ?? 0}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
