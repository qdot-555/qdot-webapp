"use client";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ReportCommonFilters } from "@/lib/reports/types";

export default function ReportsFilterBar({
  filters,
  onChange,
}: {
  filters: ReportCommonFilters;
  onChange: (next: ReportCommonFilters) => void;
}) {
  return (
    <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-5">
      <Select value={filters.rangePreset} onValueChange={(v) => onChange({ ...filters, rangePreset: v as ReportCommonFilters["rangePreset"] })}>
        <SelectTrigger><SelectValue placeholder="Range" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="7d">Last 7d</SelectItem>
          <SelectItem value="30d">Last 30d</SelectItem>
          <SelectItem value="90d">Last 90d</SelectItem>
          <SelectItem value="365d">Last 365d</SelectItem>
          <SelectItem value="custom">Custom</SelectItem>
        </SelectContent>
      </Select>
      <Input placeholder="Workspace ID" value={filters.workspaceId ?? ""} onChange={(e) => onChange({ ...filters, workspaceId: e.target.value || null })} />
      <Input placeholder="Board ID" value={filters.boardId ?? ""} onChange={(e) => onChange({ ...filters, boardId: e.target.value || null })} />
      <Input placeholder="Assignee/User ID" value={filters.assigneeUserId ?? ""} onChange={(e) => onChange({ ...filters, assigneeUserId: e.target.value || null })} />
      <Input placeholder="Customer ID" value={filters.customerId ?? ""} onChange={(e) => onChange({ ...filters, customerId: e.target.value || null })} />
    </div>
  );
}
