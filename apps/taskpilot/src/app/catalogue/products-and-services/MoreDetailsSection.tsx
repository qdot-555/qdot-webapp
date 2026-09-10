"use client";

import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { ChevronRight, LockIcon } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { GoodsServiceFormValues } from "@/lib/validations/goods-service";
import { ToggleSwitch } from "./form-fields";

interface MoreDetailsSectionProps {
  form: UseFormReturn<GoodsServiceFormValues>;
  /** Wording for the helper text under the online-store toggle. */
  type: "product" | "service";
}

/** The collapsed peach panel holding discount, stock and visibility settings. */
export default function MoreDetailsSection({ form, type }: MoreDetailsSectionProps) {
  const [open, setOpen] = useState(false);

  const {
    register,
    setValue,
    watch,
    formState: { errors },
  } = form;

  const discountMode = watch("discountMode");
  const showInOnlineStore = watch("showInOnlineStore");
  const notForSale = watch("notForSale");

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="rounded-xl bg-chart-4/15 p-4">
        <CollapsibleTrigger className="group/more flex w-full items-start gap-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]/more:rotate-90" />
          <span>
            <span className="font-display block text-sm font-bold">More Details?</span>
            <span className="block text-sm text-muted-foreground">
              Cess, Show in online store, Discount, Inventory tracking, Low stock
              alerts etc..
            </span>
          </span>
        </CollapsibleTrigger>

        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {/* Discount + how it is applied */}
            <div className="space-y-2">
              <Label htmlFor="discount">Discount</Label>
              <div className="flex items-center rounded-md border bg-background shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                <Input
                  id="discount"
                  inputMode="decimal"
                  placeholder="0"
                  className="border-0 shadow-none focus-visible:ring-0"
                  {...register("discount")}
                />
                <Select
                  value={discountMode}
                  onValueChange={(v) =>
                    setValue("discountMode", v as "percentage" | "amount", {
                      shouldDirty: true,
                    })
                  }
                >
                  <SelectTrigger
                    aria-label="Discount type"
                    className="w-40 shrink-0 rounded-l-none border-0 border-l bg-muted/60 shadow-none focus-visible:ring-0"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Percentage (%)</SelectItem>
                    <SelectItem value="amount">Amount (₹)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Discount will be calculated based on the selected option. In Online
                Store, discount will be shown as per the selected option.
              </p>
              {errors.discount && (
                <p className="text-sm text-destructive">{errors.discount.message}</p>
              )}
            </div>

            {/* Per-product cap — a paid feature in the reference, so it is shown
                locked rather than pretending to work. */}
            <div className="space-y-2">
              <Label htmlFor="maxDiscount" className="text-muted-foreground">
                Max Discount % Allowed
                <LockIcon className="h-3.5 w-3.5" />
              </Label>
              <Input
                id="maxDiscount"
                disabled
                placeholder="eg. 10"
                className="bg-muted/60"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="lowStockAlert">Low Stock Alert at</Label>
              <Input
                id="lowStockAlert"
                inputMode="numeric"
                placeholder="0"
                className="bg-background"
                {...register("lowStockAlert")}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                You will be notified once the stock reaches the minimum stock qty.
                (BETA)
              </p>
              {errors.lowStockAlert && (
                <p className="text-sm text-destructive">
                  {errors.lowStockAlert.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="showInOnlineStore">Promote to shop</Label>
              <ToggleSwitch
                id="showInOnlineStore"
                checked={showInOnlineStore}
                onChange={(v) =>
                  setValue("showInOnlineStore", v, { shouldDirty: true })
                }
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Off by default. Turn it on — or use Promote on the {type}&apos;s
                card — to put it in the Marketplace shop buyers browse.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="notForSale">Not For sale</Label>
              <ToggleSwitch
                id="notForSale"
                checked={notForSale}
                onChange={(v) => setValue("notForSale", v, { shouldDirty: true })}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Hides the item for sale and shows only while making a purchase. eg.
                Office equipment
              </p>
            </div>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
