"use client";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ReportsFilterBar from "@/components/reports/ReportsFilterBar";
import ReportsKpiCards from "@/components/reports/ReportsKpiCards";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { REPORTS_DEFAULT_FILTERS } from "@/lib/reports/dashboard";
import { useCustomersReport } from "@/lib/hooks";

export default function CustomersReportClient({ orgId }: { orgId: string }) {
  const [filters, setFilters] = useState(REPORTS_DEFAULT_FILTERS);
  const query = useMemo(() => new URLSearchParams({ ...(filters.workspaceId ? { workspaceId: filters.workspaceId } : {}), ...(filters.customerId ? { customerId: filters.customerId } : {}), rangePreset: filters.rangePreset }), [filters]);
  const { data, isLoading, error } = useCustomersReport({ orgId, query });
  const report = data?.data;
  const rows = report?.rows ?? [];
  const open = rows.reduce((a, r) => a + r.openTasks, 0);
  const completed = rows.reduce((a, r) => a + r.completedTasks, 0);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-muted-foreground">Loading customers report...</p>
      </div>
    );
  }
  if (error || !report) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-destructive">
          {error instanceof Error ? error.message : "Could not load customers report."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-tour="reports-customers-content">
      <ReportsFilterBar filters={filters} onChange={setFilters} />
      <ReportsKpiCards items={[{ label: "Customers", value: rows.length }, { label: "Open tasks", value: open }, { label: "Completed tasks", value: completed }]} />

      <Card>
        <CardHeader><CardTitle>Open tasks by customer</CardTitle></CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="customerName" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="openTasks" fill="#3b82f6" />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Customer summary</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Open</TableHead>
                <TableHead>Completed</TableHead>
                <TableHead>Overdue</TableHead>
                <TableHead>Logged mins</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.customerId}>
                  <TableCell>{row.customerName}</TableCell>
                  <TableCell>{row.companyName ?? "-"}</TableCell>
                  <TableCell>{row.openTasks}</TableCell>
                  <TableCell>{row.completedTasks}</TableCell>
                  <TableCell>{row.overdueTasks}</TableCell>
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
