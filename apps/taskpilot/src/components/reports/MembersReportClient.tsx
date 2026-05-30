"use client";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ReportsFilterBar from "@/components/reports/ReportsFilterBar";
import ReportsKpiCards from "@/components/reports/ReportsKpiCards";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { REPORTS_DEFAULT_FILTERS } from "@/lib/reports/dashboard";
import { useMembersReport } from "@/lib/hooks";

export default function MembersReportClient({ orgId }: { orgId: string }) {
  const [filters, setFilters] = useState(REPORTS_DEFAULT_FILTERS);
  const query = useMemo(() => new URLSearchParams({ ...(filters.workspaceId ? { workspaceId: filters.workspaceId } : {}), ...(filters.assigneeUserId ? { assigneeUserId: filters.assigneeUserId } : {}), rangePreset: filters.rangePreset }), [filters]);
  const { data, isLoading, error } = useMembersReport({ orgId, query });
  const report = data?.data;
  const rows = report?.rows ?? [];

  if (isLoading) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-muted-foreground">Loading members report...</p>
      </div>
    );
  }
  if (error || !report) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-destructive">
          {error instanceof Error ? error.message : "Could not load members report."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-tour="reports-members-content">
      <ReportsFilterBar filters={filters} onChange={setFilters} />
      <ReportsKpiCards items={[{ label: "Members", value: rows.length }, { label: "Open assigned", value: rows.reduce((a, r) => a + r.openTasksAssigned, 0) }, { label: "Completed assigned", value: rows.reduce((a, r) => a + r.completedTasksAssigned, 0) }]} />

      <Card>
        <CardHeader><CardTitle>Assigned open tasks by member</CardTitle></CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="displayName" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="openTasksAssigned" fill="#3b82f6" />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Member summary</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Branches</TableHead>
                <TableHead>Open</TableHead>
                <TableHead>Completed</TableHead>
                <TableHead>Logged mins</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.membershipId}>
                  <TableCell>{row.displayName ?? row.email ?? "Unknown"}</TableCell>
                  <TableCell className="capitalize">{row.role}</TableCell>
                  <TableCell className="capitalize">{row.status}</TableCell>
                  <TableCell>{row.branchCount}</TableCell>
                  <TableCell>{row.openTasksAssigned}</TableCell>
                  <TableCell>{row.completedTasksAssigned}</TableCell>
                  <TableCell>{row.loggedMinutes}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
