"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, UserPlus, X } from "lucide-react";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export type CollaboratorOption = {
  userId: string;
  displayName: string | null;
  email: string | null;
  avatarUrl?: string | null;
  phoneNumber?: string | null;
  isPending?: boolean;
};

interface MultiCollaboratorPickerProps {
  value: string[];
  onChange: (userIds: string[]) => void;
  collaborators: CollaboratorOption[];
  excludeUserIds?: string[];
  onInviteCollaborator?: () => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  popoverClassName?: string;
  showChips?: boolean;
}

export function MultiCollaboratorPicker({
  value,
  onChange,
  collaborators,
  excludeUserIds = [],
  onInviteCollaborator,
  placeholder = "Add collaborators",
  disabled = false,
  id,
  className,
  popoverClassName,
  showChips = true,
}: MultiCollaboratorPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const excludeSet = useMemo(() => new Set(excludeUserIds), [excludeUserIds]);
  const availableCollaborators = useMemo(
    () => collaborators.filter((c) => !excludeSet.has(c.userId)),
    [collaborators, excludeSet]
  );

  const selectedSet = useMemo(() => new Set(value), [value]);
  const selectedCollaborators = useMemo(
    () => availableCollaborators.filter((c) => selectedSet.has(c.userId)),
    [availableCollaborators, selectedSet]
  );

  const filteredCollaborators = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return availableCollaborators;
    return availableCollaborators.filter(
      (c) =>
        (c.displayName?.toLowerCase() || "").includes(q) ||
        (c.email?.toLowerCase() || "").includes(q)
    );
  }, [availableCollaborators, search]);

  const toggle = (userId: string) => {
    if (selectedSet.has(userId)) {
      // Deselect current collaborator
      onChange([]);
    } else {
      // Replace any existing collaborator with the new one (max 1 per task)
      onChange([userId]);
    }
    setOpen(false);
  };

  const remove = (userId: string) => {
    onChange(value.filter((id) => id !== userId));
  };

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((p) => p[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <div className={cn("space-y-2", className)}>
      {showChips && selectedCollaborators.length > 0 ? (
        <div className="flex flex-wrap gap-1.5" aria-label="Selected collaborators">
          {selectedCollaborators.map((c) => (
            <Badge
              key={c.userId}
              variant="secondary"
              className="gap-1.5 py-1 pl-2 pr-1 font-normal"
            >
              <Avatar className="h-4 w-4">
                {c.avatarUrl ? <AvatarImage src={c.avatarUrl} alt="" /> : null}
                <AvatarFallback className="text-[9px] bg-muted text-muted-foreground">
                  {getInitials(c.displayName || c.email || "C")}
                </AvatarFallback>
              </Avatar>
              <span className="truncate max-w-[140px] text-xs">
                {c.displayName || c.email}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={disabled}
                className="h-4 w-4 rounded-full p-0 hover:bg-muted"
                onClick={() => remove(c.userId)}
                aria-label={`Remove ${c.displayName || c.email}`}
              >
                <X className="h-3 w-3" />
              </Button>
            </Badge>
          ))}
        </div>
      ) : null}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="w-full justify-between font-normal text-muted-foreground hover:text-foreground h-9 bg-background/50 border-input"
          >
            <span className="truncate">
              {selectedCollaborators.length === 0
                ? placeholder
                : (selectedCollaborators[0]?.displayName || selectedCollaborators[0]?.email || "Collaborator")}
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className={cn("w-80 p-0", popoverClassName)}
          align="start"
        >
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Search collaborators..."
              value={search}
              onValueChange={setSearch}
            />
            <CommandList>
              <CommandEmpty>
                <div className="py-4 text-center text-sm">
                  <p className="text-muted-foreground">No collaborators found.</p>
                  {onInviteCollaborator ? (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="mt-1 text-primary"
                      onClick={() => {
                        setOpen(false);
                        onInviteCollaborator();
                      }}
                    >
                      <UserPlus className="mr-1.5 h-3.5 w-3.5" />
                      Invite new collaborator
                    </Button>
                  ) : null}
                </div>
              </CommandEmpty>

              <CommandGroup heading="Collaborator">
                {filteredCollaborators.map((c) => {
                  const selected = selectedSet.has(c.userId);
                  // When another collaborator is already selected, dim non-selected entries
                  const hasSelection = value.length > 0;
                  return (
                    <CommandItem
                      key={c.userId}
                      value={c.userId}
                      onSelect={() => toggle(c.userId)}
                      className={cn(
                        "flex items-center justify-between py-2 cursor-pointer",
                        hasSelection && !selected && "opacity-50"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar className="h-6 w-6 shrink-0">
                          {c.avatarUrl ? <AvatarImage src={c.avatarUrl} alt="" /> : null}
                          <AvatarFallback className="text-[10px] bg-muted">
                            {getInitials(c.displayName || c.email || "C")}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-medium leading-none truncate">
                              {c.displayName || c.email}
                            </p>
                            {c.isPending ? (
                              <Badge
                                variant="outline"
                                className="text-[9px] px-1 py-0 text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10 font-normal"
                              >
                                Pending
                              </Badge>
                            ) : null}
                          </div>
                          {c.displayName && c.email ? (
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {c.email}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <Check
                        className={cn(
                          "ml-2 h-4 w-4 shrink-0 text-primary transition-opacity",
                          selected ? "opacity-100" : "opacity-0"
                        )}
                      />
                    </CommandItem>
                  );
                })}
              </CommandGroup>

              {onInviteCollaborator ? (
                <div className="p-1 border-t border-border">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start text-xs text-primary font-normal hover:bg-primary/5"
                    onClick={() => {
                      setOpen(false);
                      onInviteCollaborator();
                    }}
                  >
                    <UserPlus className="mr-2 h-3.5 w-3.5" />
                    Invite collaborator
                  </Button>
                </div>
              ) : null}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
