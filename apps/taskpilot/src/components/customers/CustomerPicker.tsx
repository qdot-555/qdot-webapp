"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { CustomerOptionLabel } from "@/components/customers/CustomerOptionLabel";
import { filterCustomers, type CustomerLite } from "@/lib/customer-lite";
import { cn } from "@/lib/utils";

const CLEAR_VALUE = "__clear__";

interface CustomerPickerProps {
  value: string | null;
  onChange: (customerId: string | null) => void;
  customers: CustomerLite[];
  allowClear?: boolean;
  clearLabel?: string;
  onAddCustomer?: () => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  /**
   * `full` — multi-line customer label in the trigger (default).
   * `name` — selected customer name only (use when detail is shown elsewhere).
   */
  triggerMode?: "full" | "name";
  /** Wider popover for name-mode / summary-card actions. */
  popoverClassName?: string;
}

export function CustomerPicker({
  value,
  onChange,
  customers,
  allowClear = true,
  clearLabel = "No customer",
  onAddCustomer,
  placeholder = "Select customer",
  disabled = false,
  id,
  className,
  triggerMode = "full",
  popoverClassName,
}: CustomerPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const selected = customers.find((customer) => customer.id === value) ?? null;
  const filteredCustomers = useMemo(
    () => filterCustomers(customers, search),
    [customers, search]
  );

  const handleSelect = (nextValue: string) => {
    if (nextValue === CLEAR_VALUE) {
      onChange(null);
    } else {
      onChange(nextValue);
    }
    setOpen(false);
    setSearch("");
  };

  const triggerLabel =
    selected == null
      ? placeholder
      : triggerMode === "name"
        ? selected.customerName
        : null;

  return (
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
            "h-auto min-h-9 justify-between px-3 py-2 font-normal",
            triggerMode === "full" ? "w-full" : "w-auto max-w-full",
            !selected && "text-muted-foreground",
            className
          )}
        >
          <span className="min-w-0 flex-1 truncate text-left text-sm">
            {triggerLabel !== null ? (
              triggerLabel
            ) : selected ? (
              <CustomerOptionLabel customer={selected} compact />
            ) : (
              placeholder
            )}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className={cn(
          "w-[var(--radix-popover-trigger-width)] p-0",
          triggerMode === "name" && "min-w-[20rem]",
          popoverClassName
        )}
        align={triggerMode === "name" ? "end" : "start"}
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search name, company, GSTIN..."
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            <CommandEmpty>
              {onAddCustomer ? (
                <div className="flex flex-col items-center gap-2 px-2 py-3">
                  <p className="text-sm text-muted-foreground">No customers found.</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5"
                    onClick={() => {
                      setOpen(false);
                      setSearch("");
                      onAddCustomer();
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    Add customer
                  </Button>
                </div>
              ) : (
                "No customers found."
              )}
            </CommandEmpty>
            <CommandGroup>
              {allowClear ? (
                <CommandItem value={CLEAR_VALUE} onSelect={handleSelect}>
                  <Check
                    className={cn("mr-2 h-4 w-4", value === null ? "opacity-100" : "opacity-0")}
                  />
                  {clearLabel}
                </CommandItem>
              ) : null}
              {filteredCustomers.map((customer) => (
                <CommandItem
                  key={customer.id}
                  value={customer.id}
                  onSelect={handleSelect}
                  className="items-start py-2"
                >
                  <Check
                    className={cn(
                      "mr-2 mt-1 h-4 w-4 shrink-0",
                      value === customer.id ? "opacity-100" : "opacity-0"
                    )}
                  />
                  <CustomerOptionLabel customer={customer} compact className="flex-1" />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          {onAddCustomer ? (
            <div className="border-t border-border/60 p-1">
              <button
                type="button"
                className={cn(
                  "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-primary",
                  "outline-none hover:bg-accent focus-visible:bg-accent"
                )}
                onClick={() => {
                  setOpen(false);
                  setSearch("");
                  onAddCustomer();
                }}
              >
                <Plus className="h-4 w-4 shrink-0" />
                Add customer
              </button>
            </div>
          ) : null}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
