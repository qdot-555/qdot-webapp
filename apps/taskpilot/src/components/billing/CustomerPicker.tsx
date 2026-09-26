"use client";

import { useMemo, useState } from "react";
import { ChevronsUpDown, Plus } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useCreateCustomer } from "@/lib/hooks/useCustomers";
import { createCustomerSchema, type CustomerData } from "@/lib/validations";
import { formatCurrency } from "@/lib/format-currency";
import { toPaise, formatPaise } from "@/lib/billing/calc";
import { balanceDue } from "@/lib/billing/types";
import { useBillingDocuments } from "./hooks";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function customerLabel(c: Pick<CustomerData, "companyName" | "customerName">) {
  return c.companyName || c.customerName;
}

/**
 * What each customer still owes across their unpaid invoices, in paise. The
 * list API returns only the latest 500, so with more than that unpaid the sums
 * are partial and `partial` says so.
 */
function useOutstandingByCustomer() {
  const { data } = useBillingDocuments("invoice", { status: "unpaid" });
  return useMemo(() => {
    const map = new Map<string, number>();
    const documents = data?.documents ?? [];
    for (const d of documents) {
      if (!d.customerId) continue;
      map.set(d.customerId, (map.get(d.customerId) ?? 0) + toPaise(balanceDue(d)));
    }
    const partial = documents.length >= 500 && (data?.counts.unpaid ?? 0) > documents.length;
    return { byCustomer: map, partial };
  }, [data]);
}

/**
 * Pick the customer to bill: a search over name, company, phone and GSTIN,
 * with what each one still owes, and a way to add one without leaving.
 */
export function CustomerPicker({
  customers,
  loading,
  value,
  fallbackName,
  onChange,
}: {
  customers: CustomerData[];
  loading: boolean;
  value: string;
  /** Shown when the chosen customer is no longer in the list (removed since). */
  fallbackName?: string;
  onChange: (customer: Pick<CustomerData, "id" | "gstin">) => void;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const { byCustomer: outstanding, partial } = useOutstandingByCustomer();
  const selected = customers.find((c) => c.id === value);

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="mt-1 w-full justify-between font-normal"
          >
            <span className={selected || fallbackName ? "truncate" : "truncate text-muted-foreground"}>
              {selected
                ? customerLabel(selected)
                : fallbackName || (loading ? "Loading customers…" : "Search your customers, company, GSTIN…")}
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-80 p-0" align="start">
          <Command>
            <CommandInput placeholder="Search by name, company, phone or GSTIN" />
            <CommandList>
              <CommandEmpty>{loading ? "Loading…" : "No customer matches."}</CommandEmpty>
              <CommandGroup>
                {customers.map((c) => {
                  const owes = outstanding.get(c.id) ?? 0;
                  return (
                    <CommandItem
                      key={c.id}
                      value={`${c.customerName} ${c.companyName ?? ""} ${c.phoneNumber} ${c.gstin ?? ""} ${c.id}`}
                      onSelect={() => {
                        onChange(c);
                        setOpen(false);
                      }}
                    >
                      <div className="flex w-full items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                          {initials(customerLabel(c))}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{customerLabel(c)}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {[c.phoneNumber, c.gstin].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                        {owes > 0 && (
                          <span className="shrink-0 text-xs font-medium text-red-600 tabular-nums">
                            {formatCurrency(formatPaise(owes))}
                          </span>
                        )}
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
          <button
            type="button"
            className="flex w-full items-center gap-1.5 border-t px-3 py-2 text-sm font-medium text-primary hover:bg-muted/50"
            onClick={() => {
              setOpen(false);
              setCreating(true);
            }}
          >
            <Plus className="h-4 w-4" /> Create customer
          </button>
        </PopoverContent>
      </Popover>
      {selected && (outstanding.get(selected.id) ?? 0) > 0 && (
        <p className="mt-1 text-xs text-red-600">
          Pending balance {partial && "at least "}
          {formatCurrency(formatPaise(outstanding.get(selected.id) ?? 0))}
          {partial && " (only the latest 500 unpaid invoices are counted)"}
        </p>
      )}
      <CreateCustomerSheet
        open={creating}
        onOpenChange={setCreating}
        onCreated={(c) => onChange(c)}
      />
    </>
  );
}

function CreateCustomerSheet({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (customer: CustomerData) => void;
}) {
  const empty = { customerName: "", phoneNumber: "", email: "", companyName: "", gstin: "", companyAddress: "" };
  const [form, setForm] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const create = useCreateCustomer();
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    setError(null);
    const parsed = createCustomerSchema.safeParse({
      ...form,
      customerName: form.customerName.trim(),
      phoneNumber: form.phoneNumber.trim(),
      email: form.email.trim(),
      gstin: form.gstin.trim().toUpperCase(),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the details");
      return;
    }
    try {
      const customer = await create.mutateAsync(parsed.data);
      onCreated(customer);
      setForm(empty);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the customer");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>Add customer</SheetTitle>
          <SheetDescription>Saved to your customers, and picked for this document.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          <label className="block text-sm font-medium">
            Name <span className="text-destructive">*</span>
            <Input className="mt-1" value={form.customerName} onChange={set("customerName")} maxLength={200} autoFocus />
          </label>
          <label className="block text-sm font-medium">
            Phone <span className="text-destructive">*</span>
            <div className="mt-1 flex">
              <span className="flex items-center rounded-l-md border border-r-0 bg-muted px-2 text-sm text-muted-foreground">
                +91
              </span>
              <Input
                className="rounded-l-none"
                inputMode="tel"
                value={form.phoneNumber}
                onChange={set("phoneNumber")}
                maxLength={20}
              />
            </div>
          </label>
          <label className="block text-sm font-medium">
            Email <span className="text-destructive">*</span>
            <Input className="mt-1" type="email" value={form.email} onChange={set("email")} maxLength={100} />
          </label>
          <div className="pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Company details <span className="font-normal normal-case">(optional)</span>
          </div>
          <label className="block text-sm font-medium">
            GSTIN
            <Input
              className="mt-1 uppercase"
              value={form.gstin}
              onChange={set("gstin")}
              maxLength={15}
              placeholder="29AABCU9603R1ZM"
            />
          </label>
          <label className="block text-sm font-medium">
            Company name
            <Input className="mt-1" value={form.companyName} onChange={set("companyName")} maxLength={200} />
          </label>
          <label className="block text-sm font-medium">
            Billing address
            <Textarea className="mt-1" rows={3} value={form.companyAddress} onChange={set("companyAddress")} maxLength={500} />
          </label>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <SheetFooter className="border-t sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={create.isPending}>
            {create.isPending && <LoadingSpinner size="sm" className="mr-1.5" />}
            Save customer
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
