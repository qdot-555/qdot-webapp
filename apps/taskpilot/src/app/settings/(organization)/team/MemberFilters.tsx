"use client";

import { useState, useMemo } from "react";
import {
  Building2,
  Crown,
  Shield,
  User,
  Eye,
  X,
  ChevronDown,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Separator } from "@/components/ui/separator";
import { type Branch } from "@/lib/hooks/useBranches";

// ============================================================================
// Types
// ============================================================================

export type Role = "owner" | "admin" | "member" | "viewer" | "collaborator";

export interface FilterState {
  roles: Role[];
  branches: string[]; // branch IDs
  branchAssignment: "any" | "assigned" | "unassigned";
}

interface MemberFiltersProps {
  branches: Branch[];
  filters: FilterState;
  onFiltersChange: (filters: FilterState) => void;
}

// ============================================================================
// Constants
// ============================================================================

const roleOptions: { value: Role; label: string; icon: React.ComponentType<{ className?: string }>; color: string }[] = [
  { value: "owner", label: "Owner", icon: Crown, color: "text-amber-500" },
  { value: "admin", label: "Admin", icon: Shield, color: "text-blue-500" },
  { value: "member", label: "Member", icon: User, color: "text-green-500" },
  { value: "viewer", label: "Viewer", icon: Eye, color: "text-muted-foreground" },
];

const assignmentOptions = [
  { value: "any" as const, label: "Any assignment" },
  { value: "assigned" as const, label: "Has branch assigned" },
  { value: "unassigned" as const, label: "No branch assigned" },
];

// ============================================================================
// Component
// ============================================================================

export default function MemberFilters({ branches, filters, onFiltersChange }: MemberFiltersProps) {
  const [roleOpen, setRoleOpen] = useState(false);
  const [branchOpen, setBranchOpen] = useState(false);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.roles.length > 0) count++;
    if (filters.branches.length > 0) count++;
    if (filters.branchAssignment !== "any") count++;
    return count;
  }, [filters]);

  const selectedBranchNames = useMemo(() => {
    return branches
      .filter((b) => filters.branches.includes(b.id))
      .map((b) => b.name);
  }, [branches, filters.branches]);

  const toggleRole = (role: Role) => {
    const newRoles = filters.roles.includes(role)
      ? filters.roles.filter((r) => r !== role)
      : [...filters.roles, role];
    onFiltersChange({ ...filters, roles: newRoles });
  };

  const toggleBranch = (branchId: string) => {
    const newBranches = filters.branches.includes(branchId)
      ? filters.branches.filter((b) => b !== branchId)
      : [...filters.branches, branchId];
    onFiltersChange({ ...filters, branches: newBranches });
  };

  const clearFilters = () => {
    onFiltersChange({ roles: [], branches: [], branchAssignment: "any" });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Role Filter */}
      <Popover open={roleOpen} onOpenChange={setRoleOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 gap-1">
            <User className="h-3.5 w-3.5" />
            Role
            {filters.roles.length > 0 && (
              <Badge variant="secondary" className="ml-1 h-5 px-1 text-xs">
                {filters.roles.length}
              </Badge>
            )}
            <ChevronDown className="h-3.5 w-3.5 ml-1 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-48 p-0" align="start">
          <Command>
            <CommandList>
              <CommandGroup>
                {roleOptions.map((option) => {
                  const Icon = option.icon;
                  const isSelected = filters.roles.includes(option.value);
                  return (
                    <CommandItem
                      key={option.value}
                      onSelect={() => toggleRole(option.value)}
                      className="gap-2"
                    >
                      <div className={cn(
                        "flex h-4 w-4 items-center justify-center rounded-sm border",
                        isSelected ? "bg-primary border-primary" : "border-muted-foreground/30"
                      )}>
                        {isSelected && <Check className="h-3 w-3 text-primary-foreground" />}
                      </div>
                      <Icon className={cn("h-4 w-4", option.color)} />
                      {option.label}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {/* Branch Filter */}
      <Popover open={branchOpen} onOpenChange={setBranchOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 gap-1">
            <Building2 className="h-3.5 w-3.5" />
            Branch
            {filters.branches.length > 0 && (
              <Badge variant="secondary" className="ml-1 h-5 px-1 text-xs">
                {filters.branches.length}
              </Badge>
            )}
            <ChevronDown className="h-3.5 w-3.5 ml-1 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-0" align="start">
          <Command>
            <CommandInput placeholder="Search branches..." />
            <CommandList>
              <CommandEmpty>No branches found.</CommandEmpty>
              <CommandGroup heading="Assignment">
                {assignmentOptions.map((option) => (
                  <CommandItem
                    key={option.value}
                    onSelect={() => onFiltersChange({ ...filters, branchAssignment: option.value })}
                    className="gap-2"
                  >
                    <div className={cn(
                      "flex h-4 w-4 items-center justify-center rounded-full border",
                      filters.branchAssignment === option.value
                        ? "bg-primary border-primary"
                        : "border-muted-foreground/30"
                    )}>
                      {filters.branchAssignment === option.value && (
                        <div className="h-2 w-2 rounded-full bg-primary-foreground" />
                      )}
                    </div>
                    {option.label}
                  </CommandItem>
                ))}
              </CommandGroup>
              {branches.length > 0 && (
                <>
                  <CommandSeparator />
                  <CommandGroup heading="Branches">
                    {branches.map((branch) => {
                      const isSelected = filters.branches.includes(branch.id);
                      return (
                        <CommandItem
                          key={branch.id}
                          onSelect={() => toggleBranch(branch.id)}
                          className="gap-2"
                        >
                          <div className={cn(
                            "flex h-4 w-4 items-center justify-center rounded-sm border",
                            isSelected ? "bg-primary border-primary" : "border-muted-foreground/30"
                          )}>
                            {isSelected && <Check className="h-3 w-3 text-primary-foreground" />}
                          </div>
                          <Building2 className="h-4 w-4 text-muted-foreground" />
                          <span className="truncate">{branch.name}</span>
                          <Badge variant="outline" className="ml-auto text-xs">
                            {branch.type}
                          </Badge>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {/* Active Filters Display */}
      {activeFilterCount > 0 && (
        <>
          <Separator orientation="vertical" className="h-6" />
          <div className="flex flex-wrap items-center gap-1">
            {filters.roles.map((role) => {
              const option = roleOptions.find((r) => r.value === role);
              if (!option) return null;
              const Icon = option.icon;
              return (
                <Badge
                  key={role}
                  variant="secondary"
                  className="gap-1 pl-1.5 pr-1 h-6"
                >
                  <Icon className={cn("h-3 w-3", option.color)} />
                  {option.label}
                  <button
                    onClick={() => toggleRole(role)}
                    className="ml-0.5 hover:bg-muted rounded-sm"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              );
            })}
            {selectedBranchNames.map((name, idx) => (
              <Badge
                key={filters.branches[idx]}
                variant="secondary"
                className="gap-1 pl-1.5 pr-1 h-6"
              >
                <Building2 className="h-3 w-3" />
                {name}
                <button
                  onClick={() => toggleBranch(filters.branches[idx])}
                  className="ml-0.5 hover:bg-muted rounded-sm"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
            {filters.branchAssignment !== "any" && (
              <Badge variant="secondary" className="gap-1 pl-1.5 pr-1 h-6">
                {filters.branchAssignment === "assigned" ? "Has branch" : "No branch"}
                <button
                  onClick={() => onFiltersChange({ ...filters, branchAssignment: "any" })}
                  className="ml-0.5 hover:bg-muted rounded-sm"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="h-6 px-2 text-xs text-muted-foreground"
            >
              Clear all
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

