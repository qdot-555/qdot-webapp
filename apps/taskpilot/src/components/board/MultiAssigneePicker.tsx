"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Lock, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
} from "@/components/ui/command";
import { TASK_ASSIGNEES } from "@/config/task-assignees";
import type { Member } from "@/components/board/board-types";
import { cn } from "@/lib/utils";

interface MultiAssigneePickerProps {
  value: string[];
  onChange: (userIds: string[]) => void;
  members: Member[];
  /** User IDs that are locked (collaborators) — shown as read-only chips, excluded from dropdown. */
  lockedUserIds?: string[];
  lockedMembers?: { userId: string; displayName: string; avatarUrl: string | null }[];
  /** User IDs that are assigned by upstream contractor and cannot be removed. */
  upstreamLockedUserIds?: string[];
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  popoverClassName?: string;
  showChips?: boolean;
}

export function MultiAssigneePicker({
  value,
  onChange,
  members,
  lockedUserIds = [],
  lockedMembers = [],
  upstreamLockedUserIds = [],
  placeholder = "Add assignees",
  disabled = false,
  id,
  className,
  popoverClassName,
  showChips = true,
}: MultiAssigneePickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const lockedSet = useMemo(() => new Set(lockedUserIds), [lockedUserIds]);
  const upstreamLockedSet = useMemo(
    () => new Set(upstreamLockedUserIds),
    [upstreamLockedUserIds]
  );
  // Only count non-locked IDs toward the picker value
  const nonLockedValue = useMemo(() => value.filter((id) => !lockedSet.has(id)), [value, lockedSet]);

  const selectedSet = useMemo(() => new Set(nonLockedValue), [nonLockedValue]);
  // Members available in dropdown: exclude locked (collaborator) users
  const pickableMembers = useMemo(() => members.filter((m) => !lockedSet.has(m.userId)), [members, lockedSet]);
  const selectedMembers = useMemo(
    () => pickableMembers.filter((m) => selectedSet.has(m.userId)),
    [pickableMembers, selectedSet]
  );
  const atCap = nonLockedValue.length >= TASK_ASSIGNEES.maxPerTask;

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pickableMembers;
    return pickableMembers.filter((m) => m.displayName.toLowerCase().includes(q));
  }, [pickableMembers, search]);

  const toggle = (userId: string) => {
    if (upstreamLockedSet.has(userId)) {
      // Cannot toggle off upstream locked assignees
      return;
    }
    if (selectedSet.has(userId)) {
      onChange(nonLockedValue.filter((id) => id !== userId));
      return;
    }
    if (atCap) return;
    onChange([...nonLockedValue, userId]);
  };

  const remove = (userId: string) => {
    if (upstreamLockedSet.has(userId)) return;
    onChange(nonLockedValue.filter((id) => id !== userId));
  };

  const triggerLabel =
    nonLockedValue.length === 0
      ? placeholder
      : nonLockedValue.length === 1
        ? (selectedMembers[0]?.displayName ?? "1 assignee")
        : `${nonLockedValue.length} assignees`;

  return (
    <div className={cn("space-y-2", className)}>
      {showChips && (selectedMembers.length > 0 || lockedMembers.length > 0) ? (
        <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
          {/* Regular assignee chips */}
          {selectedMembers.map((member) => {
            const isUpstreamLocked = upstreamLockedSet.has(member.userId);
            return (
              <Badge
                key={member.userId}
                variant="secondary"
                className={cn(
                  "gap-1 font-normal",
                  isUpstreamLocked ? "pr-1.5" : "pr-1"
                )}
                title={
                  isUpstreamLocked
                    ? "Assigned by upstream contractor (locked)"
                    : undefined
                }
              >
                <Avatar className="h-4 w-4">
                  <AvatarImage src={member.avatarUrl ?? undefined} />
                  <AvatarFallback className="text-[8px]">
                    {member.displayName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="max-w-[10rem] truncate">{member.displayName}</span>
                {isUpstreamLocked ? (
                  <Lock className="h-3 w-3 opacity-60 ml-0.5" />
                ) : !disabled ? (
                  <button
                    type="button"
                    className="rounded-sm p-0.5 hover:bg-muted"
                    aria-label={`Remove ${member.displayName}`}
                    onClick={() => remove(member.userId)}
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </Badge>
            );
          })}
          {/* Collaborator chips (locked — managed from COLLABORATE section only) */}
          {lockedMembers.map((member) => (
            <Badge
              key={member.userId}
              variant="secondary"
              className="gap-1 pr-1.5 font-normal"
              title="Managed from the COLLABORATE section"
            >
              <Avatar className="h-4 w-4">
                <AvatarImage src={member.avatarUrl ?? undefined} />
                <AvatarFallback className="text-[8px] bg-muted text-muted-foreground">
                  {(member.displayName || "C").slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="max-w-[10rem] truncate">{member.displayName || "Collaborator"}</span>
            </Badge>
          ))}
        </div>
      ) : null}

      <Popover
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setSearch("");
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className={cn(
              "h-auto min-h-9 w-auto max-w-full justify-between px-3 py-2 font-normal",
              value.length === 0 && "text-muted-foreground"
            )}
          >
            <span className="min-w-0 flex-1 truncate text-left text-sm">{triggerLabel}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className={cn("min-w-[16rem] w-[var(--radix-popover-trigger-width)] p-0", popoverClassName)}
          align="end"
        >
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Search members..."
              value={search}
              onValueChange={setSearch}
            />
            <CommandList>
              <CommandEmpty>No members found.</CommandEmpty>
              <CommandGroup>
                {filteredMembers.map((member) => {
                  const isSelected = selectedSet.has(member.userId);
                  const isUpstreamLocked = upstreamLockedSet.has(member.userId);
                  const blocked = (!isSelected && atCap) || isUpstreamLocked;
                  return (
                    <CommandItem
                      key={member.userId}
                      value={member.userId}
                      disabled={blocked}
                      onSelect={() => toggle(member.userId)}
                      className="items-center py-2"
                    >
                      {isUpstreamLocked ? (
                        <Lock className="mr-2 h-4 w-4 shrink-0 opacity-60" />
                      ) : (
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4 shrink-0",
                            isSelected ? "opacity-100" : "opacity-0"
                          )}
                        />
                      )}
                      <Avatar className="mr-2 h-6 w-6 shrink-0">
                        <AvatarImage src={member.avatarUrl ?? undefined} />
                        <AvatarFallback className="text-[10px]">
                          {member.displayName.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {member.displayName}
                      </span>
                      {isUpstreamLocked && (
                        <span className="ml-2 text-[10px] text-muted-foreground">Locked</span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
            <div className="border-t border-border/60 px-2 py-1.5 text-[10px] text-muted-foreground">
              Up to {TASK_ASSIGNEES.maxPerTask} assignees
            </div>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
