"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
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
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format-currency";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { deriveAmounts, TAX_RATE_GROUPS, taxBreakdown } from "@/lib/tax-rates";
import { UNITS } from "@/lib/units";
import {
  goodsServiceFormDefaults,
  type GoodsServiceRecord,
} from "@/lib/validations/goods-service";
import { useBillingItems, useCreateCatalogueItem, type BillingItemOption } from "./hooks";

const TAX_MODE_OPTIONS = [
  { value: "without", label: "without Tax" },
  { value: "with", label: "with Tax" },
];

const TAX_OPTIONS = TAX_RATE_GROUPS.flatMap((g) =>
  g.rates.map((r) => ({ value: String(r), label: `${r}% (${taxBreakdown(r)})`, group: g.label }))
);

const UNIT_OPTIONS = UNITS.map((u) => ({ value: u.code, label: `${u.code} · ${u.label}`, keywords: [u.code, u.label] }));

const fieldClass =
  "h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * Search the catalogue, set a quantity and add it to the bill — or add a new
 * product to the catalogue without leaving the invoice.
 */
export function ProductPicker({ onAdd }: { onAdd: (item: BillingItemOption, quantity: string) => void }) {
  const itemsQuery = useBillingItems();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<BillingItemOption | null>(null);
  const [qty, setQty] = useState("1");
  const [creating, setCreating] = useState(false);

  const add = (item: BillingItemOption | null = picked) => {
    if (!item) {
      setOpen(true);
      return;
    }
    const q = /^\d{1,7}(\.\d{1,3})?$/.test(qty.trim()) && Number(qty) > 0 ? qty.trim() : "1";
    onAdd(item, q);
    setPicked(null);
    setQty("1");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverAnchor asChild>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex h-9 min-w-[16rem] flex-1 items-center gap-2 rounded-md border bg-background px-2.5 text-left text-sm"
            >
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className={cn("truncate", !picked && "text-muted-foreground")}>
                {picked ? picked.name : "Search or scan for existing products"}
              </span>
            </button>
          </PopoverAnchor>
          <PopoverContent className="w-(--radix-popover-trigger-width) min-w-80 p-0" align="start">
            <Command>
              <CommandInput placeholder="Search products & services" autoFocus />
              <CommandList>
                <CommandEmpty>
                  {itemsQuery.isLoading ? "Loading…" : "No match. Add it as a new product."}
                </CommandEmpty>
                <CommandGroup>
                  {(itemsQuery.data ?? []).map((item) => (
                    <CommandItem
                      key={item.id}
                      value={`${item.name} ${item.hsn ?? ""} ${item.id}`}
                      onSelect={() => {
                        setPicked(item);
                        setOpen(false);
                      }}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate">{item.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {item.type === "service" ? "Service" : "Product"}
                            {item.hsn ? ` · HSN ${item.hsn}` : ""} · {item.taxRate}% GST
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-medium tabular-nums">
                          {item.sellingPrice ? formatCurrency(item.sellingPrice) : ""}
                        </span>
                      </div>
                    </CommandItem>
                  ))}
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
              <Plus className="h-4 w-4" /> Add new product
            </button>
          </PopoverContent>
        </Popover>
        <Input
          aria-label="Quantity"
          className="w-20"
          inputMode="decimal"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <Button type="button" onClick={() => add()}>
          <Plus className="mr-1.5 h-4 w-4" /> Add to bill
        </Button>
      </div>
      <button
        type="button"
        className="text-xs font-medium text-primary hover:underline"
        onClick={() => setCreating(true)}
      >
        + Add new product?
      </button>
      <AddItemSheet open={creating} onOpenChange={setCreating} onCreated={(item) => add(item)} />
    </div>
  );
}

function AddItemSheet({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (item: BillingItemOption) => void;
}) {
  const empty = {
    type: "product" as "product" | "service",
    item: "",
    sellingPrice: "",
    sellingPriceTaxMode: "without" as "with" | "without",
    taxRate: "18",
    primaryUnit: "NOS",
    hsn: "",
    purchasePrice: "",
    category: "",
  };
  const [form, setForm] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const create = useCreateCatalogueItem();
  const set = <K extends keyof typeof empty>(k: K, v: (typeof empty)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    setError(null);
    const name = form.item.trim();
    if (!name) return setError("Enter the product name.");
    if (form.sellingPrice && !/^\d{1,10}(\.\d{1,2})?$/.test(form.sellingPrice.trim())) {
      return setError("Enter a valid selling price.");
    }
    if (form.purchasePrice && !/^\d{1,10}(\.\d{1,2})?$/.test(form.purchasePrice.trim())) {
      return setError("Enter a valid purchase price.");
    }
    if (form.hsn && !/^[0-9]{4,8}$/.test(form.hsn)) return setError("HSN/SAC must be 4–8 digits.");

    const record: GoodsServiceRecord = {
      ...goodsServiceFormDefaults,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      type: form.type,
      item: name,
      sellingPrice: form.sellingPrice.trim(),
      sellingPriceTaxMode: form.sellingPriceTaxMode,
      taxRate: form.taxRate,
      primaryUnit: form.primaryUnit,
      hsn: form.hsn,
      purchasePrice: form.purchasePrice.trim(),
      category: form.category.trim(),
      // The catalogue's Taxable, Tax, Invoice value and Total columns, worked
      // out the way its own form does on save.
      ...deriveAmounts(form.sellingPrice.trim(), form.sellingPriceTaxMode, form.taxRate),
    };
    try {
      await create.mutateAsync(record);
      onCreated({
        id: record.id,
        type: record.type ?? "product",
        name,
        hsn: form.hsn || null,
        unit: form.primaryUnit || null,
        taxRate: form.taxRate,
        sellingPrice: form.sellingPrice.trim() || null,
        priceIncludesTax: form.sellingPriceTaxMode === "with",
      });
      setForm(empty);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the item");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>Add item</SheetTitle>
          <SheetDescription>Saved to Products & Services and added to this bill.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          <div className="inline-flex rounded-md border p-0.5">
            {(["product", "service"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => set("type", t)}
                className={cn(
                  "rounded px-3 py-1 text-sm capitalize",
                  form.type === t ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                )}
              >
                {t}
              </button>
            ))}
          </div>
          <label className="block text-sm font-medium">
            {form.type === "service" ? "Service" : "Product"} name <span className="text-destructive">*</span>
            <Input className="mt-1" value={form.item} maxLength={200} autoFocus onChange={(e) => set("item", e.target.value)} />
          </label>
          <div className="grid grid-cols-[1fr_9rem] gap-2">
            <label className="block text-sm font-medium">
              Selling price
              <Input
                className="mt-1"
                inputMode="decimal"
                placeholder="0.00"
                value={form.sellingPrice}
                onChange={(e) => set("sellingPrice", e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              &nbsp;
              <SearchableSelect
                className={`${fieldClass} mt-1`}
                aria-label="Selling price is"
                value={form.sellingPriceTaxMode}
                onValueChange={(v) => set("sellingPriceTaxMode", v as "with" | "without")}
                options={TAX_MODE_OPTIONS}
              />
            </label>
          </div>
          <label className="block text-sm font-medium">
            Tax %
            <SearchableSelect
              className={`${fieldClass} mt-1`}
              value={form.taxRate}
              onValueChange={(v) => set("taxRate", v)}
              options={TAX_OPTIONS}
              searchPlaceholder="Rate…"
            />
          </label>
          <label className="block text-sm font-medium">
            Primary unit
            <SearchableSelect
              className={`${fieldClass} mt-1`}
              value={form.primaryUnit}
              onValueChange={(v) => set("primaryUnit", v)}
              options={UNIT_OPTIONS}
              searchPlaceholder="Type a unit, like KGS or box…"
            />
          </label>
          <div className="pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Additional information
          </div>
          <label className="block text-sm font-medium">
            HSN/SAC code
            <Input
              className="mt-1"
              inputMode="numeric"
              maxLength={8}
              value={form.hsn}
              onChange={(e) => set("hsn", e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <label className="block text-sm font-medium">
            Purchase price <span className="font-normal text-muted-foreground">(with tax)</span>
            <Input
              className="mt-1"
              inputMode="decimal"
              value={form.purchasePrice}
              onChange={(e) => set("purchasePrice", e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Category
            <Input className="mt-1" maxLength={60} value={form.category} onChange={(e) => set("category", e.target.value)} />
          </label>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <SheetFooter className="border-t sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={create.isPending}>
            {create.isPending && <LoadingSpinner size="sm" className="mr-1.5" />}
            Add item
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
