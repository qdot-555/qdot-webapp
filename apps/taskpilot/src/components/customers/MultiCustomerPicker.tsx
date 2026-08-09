"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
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
import { CustomerOptionLabel } from "@/components/customers/CustomerOptionLabel";
import { filterCustomers, type CustomerLite } from "@/lib/customer-lite";
import { cn } from "@/lib/utils";

interface MultiCustomerPickerProps {
  value: string[];
  onChange: (customerIds: string[]) => void;
  customers: CustomerLite[];
  onAddCustomer?: () => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  popoverClassName?: string;
  /** Show removable chips of the current selection above the trigger. */
  showChips?: boolean;
}

export function MultiCustomerPicker({
  value,
  onChange,
  customers,
  onAddCustomer,
  placeholder = "Add customers",
  disabled = false,
  id,
  className,
  popoverClassName,
  showChips = true,
}: MultiCustomerPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const selectedSet = useMemo(() => new Set(value), [value]);
  const selectedCustomers = useMemo(
    () => customers.filter((c) => selectedSet.has(c.id)),
    [customers, selectedSet]
  );
  const filteredCustomers = useMemo(
    () => filterCustomers(customers, search),
    [customers, search]
  );

  const toggle = (customerId: string) => {
    if (selectedSet.has(customerId)) {
      onChange(value.filter((id) => id !== customerId));
    } else {
      onChange([...value, customerId]);
    }
  };

  const remove = (customerId: string) => {
    onChange(value.filter((id) => id !== customerId));
  };

  const triggerLabel =
    value.length === 0
      ? placeholder
      : value.length === 1
        ? (selectedCustomers[0]?.customerName ?? "1 customer")
        : `${value.length} customers`;

  return (
    <div className={cn("space-y-2", className)}>
      {showChips && selectedCustomers.length > 0 ? (
        <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
          {selectedCustomers.map((customer) => (
            <Badge
              key={customer.id}
              variant="secondary"
              className="gap-1 pr-1 font-normal"
            >
              <span className="max-w-[10rem] truncate">{customer.customerName}</span>
              {!disabled ? (
                <button
                  type="button"
                  className="rounded-sm p-0.5 hover:bg-muted"
                  aria-label={`Remove ${customer.customerName}`}
                  onClick={() => remove(customer.id)}
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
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
          className={cn("min-w-[20rem] w-[var(--radix-popover-trigger-width)] p-0", popoverClassName)}
          align="end"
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
                {filteredCustomers.map((customer) => {
                  const isSelected = selectedSet.has(customer.id);
                  return (
                    <CommandItem
                      key={customer.id}
                      value={customer.id}
                      onSelect={() => toggle(customer.id)}
                      className="items-start py-2"
                    >
                      <Check
                        className={cn(
                          "mr-2 mt-1 h-4 w-4 shrink-0",
                          isSelected ? "opacity-100" : "opacity-0"
                        )}
                      />
                      <CustomerOptionLabel customer={customer} compact className="flex-1" />
                    </CommandItem>
                  );
                })}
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
    </div>
  );
}
