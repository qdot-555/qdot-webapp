"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format-currency";
import { deriveAmounts } from "@/lib/tax-rates";
import { goodsServiceFormDefaults, type GoodsServiceRecord } from "@/lib/validations/goods-service";
import TaxRateSelect from "./TaxRateSelect";

/** The fields Bulk Edit can change, per item. */
export interface BulkEditRow {
  id: string;
  sellingPrice: string;
  taxRate: string;
  category: string;
}

interface BulkEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The selected items, in list order. */
  records: GoodsServiceRecord[];
  onSave: (rows: BulkEditRow[]) => void;
}

/**
 * Edits the selected items side by side rather than one panel at a time. Only
 * the fields the amounts depend on are here — anything else stays in Edit Item.
 *
 * The caller mounts this only while it is open, so the draft rows can be seeded
 * once from the selection instead of being resynced in an effect.
 */
export default function BulkEditDialog({
  open,
  onOpenChange,
  records,
  onSave,
}: BulkEditDialogProps) {
  const [rows, setRows] = useState<BulkEditRow[]>(() =>
    records.map((r) => ({
      id: r.id,
      sellingPrice: r.sellingPrice ?? "",
      taxRate: r.taxRate ?? goodsServiceFormDefaults.taxRate,
      category: r.category ?? "",
    }))
  );

  const update = (id: string, patch: Partial<BulkEditRow>) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="font-display text-xl font-bold">
            Bulk Edit
          </DialogTitle>
          <DialogDescription>
            {records.length} item{records.length === 1 ? "" : "s"} selected. Totals
            are recalculated from the price and rate you set here.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[55vh] overflow-y-auto bg-muted/40 px-6 py-4">
          <div className="space-y-3">
            {rows.map((row, i) => {
              const record = records.find((r) => r.id === row.id);
              const amounts = deriveAmounts(row.sellingPrice, "without", row.taxRate);

              return (
                <div
                  key={row.id}
                  className="rounded-xl border bg-card p-3 shadow-elevation-1"
                >
                  <div className="mb-2 flex items-baseline justify-between gap-3">
                    <p className="truncate text-sm font-medium">
                      <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
                        {i + 1}
                      </span>
                      {record?.item}
                    </p>
                    <p className="font-display shrink-0 text-sm font-bold tabular-nums">
                      {formatCurrency(amounts?.total ?? record?.total)}
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`bulk-price-${row.id}`}
                        className="text-xs font-medium text-muted-foreground"
                      >
                        Selling Price
                      </label>
                      <Input
                        id={`bulk-price-${row.id}`}
                        inputMode="decimal"
                        value={row.sellingPrice}
                        placeholder="0.00"
                        onChange={(e) =>
                          update(row.id, { sellingPrice: e.target.value })
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span
                        id={`bulk-tax-label-${row.id}`}
                        className="block text-xs font-medium text-muted-foreground"
                      >
                        Tax %
                      </span>
                      <TaxRateSelect
                        id={`bulk-tax-${row.id}`}
                        labelId={`bulk-tax-label-${row.id}`}
                        value={row.taxRate}
                        onChange={(taxRate) => update(row.id, { taxRate })}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor={`bulk-category-${row.id}`}
                        className="text-xs font-medium text-muted-foreground"
                      >
                        Category
                      </label>
                      <Input
                        id={`bulk-category-${row.id}`}
                        value={row.category}
                        placeholder="Select Category"
                        onChange={(e) => update(row.id, { category: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <DialogFooter className="border-t px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => onSave(rows)}>Save Changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
