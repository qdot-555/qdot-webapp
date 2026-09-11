"use client";

import { useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { searchUnits, unitLabel } from "@/lib/units";

interface UnitSelectProps {
  id: string;
  value: string;
  onChange: (code: string) => void;
}

/**
 * Type-to-filter unit picker. Built on Popover rather than Select because the
 * reference lets you search the list from the field itself, which a Select
 * trigger cannot do.
 */
export default function UnitSelect({ id, value, onChange }: UnitSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const options = useMemo(() => searchUnits(query), [query]);

  // While the field is focused the input shows what is being typed; otherwise it
  // shows the chosen unit the way the list renders it.
  const label = unitLabel(value);
  const display = open ? query : value ? `${value}${label ? ` ${label}` : ""}` : "";

  const pick = (code: string) => {
    onChange(code);
    setQuery("");
    setOpen(false);
  };

  const clear = () => {
    onChange("");
    setQuery("");
    inputRef.current?.focus();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="relative">
          <input
            ref={inputRef}
            id={id}
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-listbox`}
            aria-autocomplete="list"
            autoComplete="off"
            value={display}
            placeholder="Select Unit"
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              if (e.key === "Enter" && open && options.length) {
                e.preventDefault();
                pick(options[0].code);
              }
            }}
            className="flex h-9 w-full rounded-md border bg-transparent py-1 pr-9 pl-3 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
          {(value || query) && (
            <button
              type="button"
              onClick={clear}
              aria-label="Clear unit"
              className="absolute top-1/2 right-2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </PopoverAnchor>

      <PopoverContent
        align="start"
        // Keep the caret in the field so filtering can continue.
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="max-h-72 w-(--radix-popover-trigger-width) overflow-y-auto p-1"
      >
        {options.length === 0 ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">No matching unit</p>
        ) : (
          <ul id={`${id}-listbox`} role="listbox" aria-label="Units">
            {options.map((unit) => (
              <li key={unit.code}>
                <button
                  type="button"
                  role="option"
                  // Spelt out, so the code and long form are not read as one word.
                  aria-label={`${unit.code} ${unit.label}`}
                  aria-selected={unit.code === value}
                  onClick={() => pick(unit.code)}
                  className={`flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground ${
                    unit.code === value ? "bg-accent/60" : ""
                  }`}
                >
                  <span className="font-semibold">{unit.code}</span>
                  <span className="text-muted-foreground">{unit.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
