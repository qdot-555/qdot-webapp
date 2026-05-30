"use client";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ReportsFilterBar from "@/components/reports/ReportsFilterBar";
import ReportsKpiCards from "@/components/reports/ReportsKpiCards";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { REPORTS_DEFAULT_FILTERS } from "@/lib/reports/dashboard";
import { useAuditReport } from "@/lib/hooks";

export default function AuditReportClient({ orgId }: { orgId: string }) {
  const [filters, setFilters] = useState(REPORTS_DEFAULT_FILTERS);
  const query = useMemo(() => new URLSearchParams({ ...(filters.workspaceId ? { workspaceId: filters.workspaceId } : {}), ...(filters.assigneeUserId ? { assigneeUserId: filters.assigneeUserId } : {}), rangePreset: filters.rangePreset }), [filters]);
  const { data, isLoading, error } = useAuditReport({ orgId, query });
  const report = data?.data;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-muted-foreground">Loading audit report...</p>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="space-y-4">
        <ReportsFilterBar filters={filters} onChange={setFilters} />
        <p className="text-sm text-destructive">
          {error instanceof Error ? error.message : "Could not load audit report."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-tour="reports-audit-content">
      <ReportsFilterBar filters={filters} onChange={setFilters} />
      <ReportsKpiCards items={[{ label: "Rows", value: report.rows.length }, { label: "Total", value: report.total }, { label: "Actions", value: report.byAction.length }, { label: "Actors", value: report.byActor.length }]} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Actions</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.byAction}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" fill="#3b82f6" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Top actors</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.byActor}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" fill="#22c55e" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Audit events</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Entity ID</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{new Date(row.createdAt).toLocaleString()}</TableCell>
                  <TableCell>{row.actorDisplayName ?? row.actorUserId}</TableCell>
                  <TableCell>{row.action}</TableCell>
                  <TableCell>{row.entityType}</TableCell>
                  <TableCell className="max-w-[260px] truncate">{row.entityId}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
