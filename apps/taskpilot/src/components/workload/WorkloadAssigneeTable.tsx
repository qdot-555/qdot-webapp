"use client";

import { useMemo, useState } from "react";
import { flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable } from "@tanstack/react-table";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import { ArrowUpDown, ChevronRight } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getRiskBadgeVariant, getRiskLabel } from "@/lib/workload/dashboard";
import type { WorkloadAssigneeRow } from "@/lib/workload/types";

export function WorkloadAssigneeTable({
  rows,
  searchValue,
  onOpenDrilldown,
}: {
  rows: WorkloadAssigneeRow[];
  searchValue: string;
  onOpenDrilldown: (request: { assigneeUserId: string; bucket: "allOpen"; title: string }) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: "total", desc: true }]);

  const columns = useMemo<ColumnDef<WorkloadAssigneeRow>[]>(
    () => [
      {
        accessorKey: "displayName",
        header: ({ column }) => (
          <Button variant="ghost" size="sm" className="-ml-3" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
            Assignee
            <ArrowUpDown className="h-4 w-4" />
          </Button>
        ),
        cell: ({ row }) => (
          <div className="flex min-w-[220px] items-center gap-3">
            <Avatar className="h-9 w-9">
              <AvatarImage src={row.original.avatarUrl ?? undefined} alt="" />
              <AvatarFallback>{(row.original.displayName ?? "?").slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="space-y-1">
              <p className="font-medium">{row.original.displayName ?? "Unknown"}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={getRiskBadgeVariant(row.original.riskLevel)}>{getRiskLabel(row.original.riskLevel)}</Badge>
                <span className="text-xs text-muted-foreground">{row.original.utilizationPercent}% utilized</span>
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "total",
        header: ({ column }) => (
          <Button variant="ghost" size="sm" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
            Total
            <ArrowUpDown className="h-4 w-4" />
          </Button>
        ),
        cell: ({ getValue }) => <span className="tabular-nums">{String(getValue())}</span>,
      },
      {
        accessorKey: "overdue",
        header: ({ column }) => (
          <Button variant="ghost" size="sm" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
            Overdue
            <ArrowUpDown className="h-4 w-4" />
          </Button>
        ),
        cell: ({ getValue }) => <span className="tabular-nums text-destructive">{String(getValue())}</span>,
      },
      {
        accessorKey: "dueWithin7Days",
        header: "Due next 7d",
        cell: ({ getValue }) => <span className="tabular-nums">{String(getValue())}</span>,
      },
      {
        accessorKey: "highPriorityCount",
        header: "High + urgent",
        cell: ({ row }) => <span className="tabular-nums">{row.original.highPriorityCount}</span>,
      },
      {
        accessorKey: "completed",
        header: "Completed",
        cell: ({ row }) => <span className="tabular-nums">{row.original.completed}</span>,
      },
      {
        accessorKey: "capacity",
        header: "Capacity",
        cell: ({ row }) => (
          <span className="text-sm text-muted-foreground">
            {row.original.total}/{row.original.capacity.effectiveCapacity}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              onOpenDrilldown({
                assigneeUserId: row.original.userId,
                bucket: "allOpen",
                title: `${row.original.displayName ?? "Assignee"} open workload`,
              })
            }
          >
            Drill in
            <ChevronRight className="h-4 w-4" />
          </Button>
        ),
      },
    ],
    [onOpenDrilldown]
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: {
      sorting,
      globalFilter: searchValue,
    },
    onSortingChange: setSorting,
    globalFilterFn: (row, _columnId, filterValue) => {
      const term = String(filterValue ?? "").trim().toLowerCase();
      if (!term) return true;
      return (row.original.displayName ?? "").toLowerCase().includes(term);
    },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Assignee table</CardTitle>
        <CardDescription>Sortable detail view for the same people and metrics shown in the charts above.</CardDescription>
      </CardHeader>
      <CardContent>
        <ScrollArea className="w-full">
          <Table aria-label="Workload assignee analysis table">
            <TableCaption>Use sorting or drill-in to inspect individual workload details.</TableCaption>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-10 text-center text-muted-foreground">
                    No assignees match the current filters.
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
