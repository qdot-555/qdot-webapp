"use client";

import * as React from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { scoreOption } from "@/lib/search/option-score";
import { cn } from "@/lib/utils";

export type SelectOption = {
  value: string;
  label: string;
  /** Extra words the option is found by, e.g. a state's name and GST code. */
  keywords?: string[];
  /** Options sharing a group are listed under that heading, in first-seen order. */
  group?: string;
};

const keyOf = (i: number) => `option-${i}`;

/**
 * A drop-in for a native <select> that can be searched: open it and type, or
 * just focus it and start typing ("k" lists Karnataka and Kerala first).
 * Takes the same className as the select it replaces.
 */
export function SearchableSelect({
  value,
  onValueChange,
  options,
  placeholder = "Select…",
  searchPlaceholder = "Type to search…",
  emptyText = "No match",
  disabled,
  className,
  id,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  onBlur,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  onBlur?: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [highlight, setHighlight] = React.useState("");
  const input = React.useRef<HTMLInputElement>(null);
  const listId = React.useId();

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const groups = React.useMemo(() => {
    const out: { heading?: string; items: { option: SelectOption; index: number }[] }[] = [];
    options.forEach((option, index) => {
      let g = out.find((x) => x.heading === option.group);
      if (!g) out.push((g = { heading: option.group, items: [] }));
      g.items.push({ option, index });
    });
    return out;
  }, [options]);

  const show = (initialSearch: string) => {
    setSearch(initialSearch);
    setHighlight(selectedIndex >= 0 && !initialSearch ? keyOf(selectedIndex) : "");
    setOpen(true);
  };

  const pick = (option: SelectOption) => {
    setOpen(false);
    if (option.value !== value) onValueChange(option.value);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => (next ? show("") : setOpen(false))}
      // Modal, so the list scrolls even inside a dialog.
      modal
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid}
          onBlur={() => !open && onBlur?.()}
          disabled={disabled}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-background px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50",
            className,
            // Last, so a select class carried over (often "block") cannot break the row.
            "flex items-center justify-between"
          )}
          onKeyDown={(e) => {
            // Typing on the closed picker opens it already searching for that letter.
            if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
              e.preventDefault();
              show(e.key);
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              show("");
            }
          }}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {/* A value no option has (a removed GSTIN or prefix) is not shown as a raw id. */}
            {selected ? selected.label : value ? "Not in the list — pick again" : placeholder}
          </span>
          <ChevronDownIcon className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-48 p-0"
        onCloseAutoFocus={() => setSearch("")}
        onOpenAutoFocus={(e) => {
          // Radix would select the text, so the next key typed would replace
          // the letter that opened the list. Put the caret after it instead.
          e.preventDefault();
          const el = input.current;
          el?.focus();
          el?.setSelectionRange(el.value.length, el.value.length);
        }}
      >
        <Command
          value={highlight}
          onValueChange={setHighlight}
          filter={(_key, query, keywords) => scoreOption(keywords ?? [], query)}
        >
          <CommandInput ref={input} placeholder={searchPlaceholder} value={search} onValueChange={setSearch} />
          <CommandList id={listId}>
            <CommandEmpty>{emptyText}</CommandEmpty>
            {groups.map((g) => (
              <CommandGroup key={g.heading ?? ""} heading={g.heading}>
                {g.items.map(({ option, index }) => (
                  <CommandItem
                    key={keyOf(index)}
                    value={keyOf(index)}
                    keywords={[option.label, ...(option.keywords ?? [])]}
                    onSelect={() => pick(option)}
                  >
                    <CheckIcon className={cn("h-4 w-4", option.value === value ? "opacity-100" : "opacity-0")} />
                    <span className="truncate">{option.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
