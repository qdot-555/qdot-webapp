"use client";

import { FilterX, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  GRANULARITY_OPTIONS,
  PRIORITY_OPTIONS,
  RANGE_PRESET_OPTIONS,
  WORKLOAD_DEFAULT_FILTERS,
} from "@/lib/workload/dashboard";
import type { WorkloadFilters as WorkloadFiltersType } from "@/lib/workload/types";

type Option = {
  value: string;
  label: string;
};

export function WorkloadFilters({
  filters,
  boards,
  members,
  searchValue,
  onSearchChange,
  onFiltersChange,
  isBoardsLoading,
  isMembersLoading,
}: {
  filters: WorkloadFiltersType;
  boards: Option[];
  members: Option[];
  searchValue: string;
  onSearchChange: (value: string) => void;
  onFiltersChange: (next: WorkloadFiltersType) => void;
  isBoardsLoading: boolean;
  isMembersLoading: boolean;
}) {
  const hasActiveFilters =
    filters.boardId !== WORKLOAD_DEFAULT_FILTERS.boardId ||
    filters.assigneeUserId !== WORKLOAD_DEFAULT_FILTERS.assigneeUserId ||
    filters.priority !== WORKLOAD_DEFAULT_FILTERS.priority ||
    filters.includeZeroTaskMembers !== WORKLOAD_DEFAULT_FILTERS.includeZeroTaskMembers ||
    filters.includeCompleted !== WORKLOAD_DEFAULT_FILTERS.includeCompleted ||
    filters.rangePreset !== WORKLOAD_DEFAULT_FILTERS.rangePreset ||
    filters.granularity !== WORKLOAD_DEFAULT_FILTERS.granularity ||
    searchValue.length > 0;

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle>Filters</CardTitle>
          <CardDescription>Use focused filters, then drill into the riskiest people or task buckets.</CardDescription>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          disabled={!hasActiveFilters}
          onClick={() => {
            onSearchChange("");
            onFiltersChange(WORKLOAD_DEFAULT_FILTERS);
          }}
        >
          <FilterX className="h-4 w-4" />
          Reset
        </Button>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <Label htmlFor="workload-search">Search assignees</Label>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="workload-search"
              value={searchValue}
              onChange={(event) => onSearchChange(event.target.value)}
              className="pl-9"
              placeholder="Search assignees"
            />
          </div>
        </div>

        <div className="lg:col-span-2">
          <Label htmlFor="workload-board">Board</Label>
          <Select
            value={filters.boardId ?? "all"}
            onValueChange={(value) => onFiltersChange({ ...filters, boardId: value === "all" ? null : value })}
          >
            <SelectTrigger id="workload-board" className="mt-2 w-full" disabled={isBoardsLoading}>
              <SelectValue placeholder={isBoardsLoading ? "Loading boards" : "All boards"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All boards</SelectItem>
              {boards.map((board) => (
                <SelectItem key={board.value} value={board.value}>
                  {board.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="lg:col-span-2">
          <Label htmlFor="workload-assignee">Assignee</Label>
          <Select
            value={filters.assigneeUserId ?? "all"}
            onValueChange={(value) =>
              onFiltersChange({ ...filters, assigneeUserId: value === "all" ? null : value })
            }
          >
            <SelectTrigger id="workload-assignee" className="mt-2 w-full" disabled={isMembersLoading}>
              <SelectValue placeholder={isMembersLoading ? "Loading people" : "Everyone"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Everyone</SelectItem>
              {members.map((member) => (
                <SelectItem key={member.value} value={member.value}>
                  {member.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="lg:col-span-2">
          <Label htmlFor="workload-priority">Priority</Label>
          <Select
            value={filters.priority ?? "all"}
            onValueChange={(value) =>
              onFiltersChange({
                ...filters,
                priority: value === "all" ? null : (value as WorkloadFiltersType["priority"]),
              })
            }
          >
            <SelectTrigger id="workload-priority" className="mt-2 w-full">
              <SelectValue placeholder="All priorities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All priorities</SelectItem>
              {PRIORITY_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="lg:col-span-2">
          <Label htmlFor="workload-range">Trend range</Label>
          <Select
            value={filters.rangePreset}
            onValueChange={(value) =>
              onFiltersChange({ ...filters, rangePreset: value as WorkloadFiltersType["rangePreset"] })
            }
          >
            <SelectTrigger id="workload-range" className="mt-2 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGE_PRESET_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="lg:col-span-1">
          <Label htmlFor="workload-granularity">Trend</Label>
          <Select
            value={filters.granularity}
            onValueChange={(value) =>
              onFiltersChange({ ...filters, granularity: value as WorkloadFiltersType["granularity"] })
            }
          >
            <SelectTrigger id="workload-granularity" className="mt-2 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GRANULARITY_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-3 lg:col-span-12 lg:flex-row lg:flex-wrap">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={filters.includeZeroTaskMembers}
              onCheckedChange={(checked) =>
                onFiltersChange({ ...filters, includeZeroTaskMembers: checked === true })
              }
            />
            <span>Show people with zero tasks</span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={filters.includeCompleted}
              onCheckedChange={(checked) => onFiltersChange({ ...filters, includeCompleted: checked === true })}
            />
            <span>Include completed tasks in scope</span>
          </label>
        </div>
      </CardContent>
    </Card>
  );
}
