"use client";

import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Member } from "@/components/board/board-types";
import {
  BOARD_DUE_FILTER_LABELS,
  type BoardDueFilter,
} from "@/lib/board-filters";

type CustomerLite = { id: string; customerName: string };

export function BoardFilterPopover({
  filterAssignee,
  onFilterAssigneeChange,
  filterPriority,
  onFilterPriorityChange,
  filterCustomerId,
  onFilterCustomerIdChange,
  filterDue,
  onFilterDueChange,
  members,
  customers,
  showAssigneeFilter,
  activeFilterCount,
}: {
  readonly filterAssignee: string | null;
  readonly onFilterAssigneeChange: (v: string | null) => void;
  readonly filterPriority: string | null;
  readonly onFilterPriorityChange: (v: string | null) => void;
  readonly filterCustomerId: string | null;
  readonly onFilterCustomerIdChange: (v: string | null) => void;
  readonly filterDue: BoardDueFilter;
  readonly onFilterDueChange: (v: BoardDueFilter) => void;
  readonly members: Member[];
  readonly customers: CustomerLite[];
  readonly showAssigneeFilter: boolean;
  readonly activeFilterCount: number;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 gap-1.5 shrink-0" data-tour="board-filters">
          <Filter className="h-4 w-4" />
          Filters
          {activeFilterCount > 0 ? (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-medium text-primary-foreground">
              {activeFilterCount}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-4">
        {showAssigneeFilter ? (
          <div className="space-y-1.5">
            <Label className="text-xs">Assignee</Label>
            <Select
              value={filterAssignee ?? "all"}
              onValueChange={(v) => onFilterAssigneeChange(v === "all" ? null : v)}
            >
              <SelectTrigger className="h-9">
                <SelectValue placeholder="All assignees" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All assignees</SelectItem>
                <SelectItem value="__unassigned__">Unassigned</SelectItem>
                {members.map((m) => (
                  <SelectItem key={m.userId} value={m.userId}>
                    {m.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label className="text-xs">Priority</Label>
          <Select
            value={filterPriority ?? "all"}
            onValueChange={(v) => onFilterPriorityChange(v === "all" ? null : v)}
          >
            <SelectTrigger className="h-9">
              <SelectValue placeholder="All priorities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All priorities</SelectItem>
              <SelectItem value="low">Low</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {customers.length > 0 ? (
          <div className="space-y-1.5">
            <Label className="text-xs">Customer</Label>
            <Select
              value={filterCustomerId ?? "all"}
              onValueChange={(v) => onFilterCustomerIdChange(v === "all" ? null : v)}
            >
              <SelectTrigger className="h-9">
                <SelectValue placeholder="All customers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All customers</SelectItem>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.customerName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label className="text-xs">Due date</Label>
          <Select
            value={filterDue ?? "all"}
            onValueChange={(v) =>
              onFilterDueChange(v === "all" ? null : (v as BoardDueFilter))
            }
          >
            <SelectTrigger className="h-9">
              <SelectValue placeholder="Any due date" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any due date</SelectItem>
              {(Object.keys(BOARD_DUE_FILTER_LABELS) as BoardDueFilter[]).map((k) =>
                k ? (
                  <SelectItem key={k} value={k}>
                    {BOARD_DUE_FILTER_LABELS[k]}
                  </SelectItem>
                ) : null
              )}
            </SelectContent>
          </Select>
        </div>
      </PopoverContent>
    </Popover>
  );
}
