"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Wand2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { RichTextEditor } from "@/components/richtext/RichTextEditor";
import {
  goodsServiceSchema,
  goodsServiceFormDefaults,
  type GoodsServiceFormValues,
} from "@/lib/validations/goods-service";
import { deriveAmounts, taxBreakdown } from "@/lib/tax-rates";
import { RequiredLabel, SectionHeading, TaxModeSelect } from "./form-fields";
import MediaField from "./MediaField";
import MoreDetailsSection from "./MoreDetailsSection";
import ServiceDetailsSection from "./ServiceDetailsSection";
import TaxRateSelect from "./TaxRateSelect";
import UnitSelect from "./UnitSelect";

interface GoodsServiceFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: GoodsServiceFormValues) => void;
  initialValues: GoodsServiceFormValues | null;
  /**
   * Whether some other item in the catalogue already goes by this name. Used for
   * a warning only — two items may legitimately share one.
   */
  isNameTaken?: (name: string) => boolean;
  /**
   * Categories to suggest under the Category field — the ones from the Categories
   * tab plus any already in use. Typing something new is still allowed.
   */
  categoryOptions?: string[];
}

/** GST portal page behind the reference's HSN/SAC helper link. */
const HSN_LOOKUP_URL = "https://services.gst.gov.in/services/searchhsnsac";

export default function GoodsServiceFormDialog({
  open,
  onOpenChange,
  onSubmit,
  initialValues,
  isNameTaken,
  categoryOptions = [],
}: GoodsServiceFormDialogProps) {
  const isEditing = !!initialValues;
  const title = isEditing ? "Edit Item" : "Add Item";

  const form = useForm<GoodsServiceFormValues>({
    resolver: zodResolver(goodsServiceSchema),
    defaultValues: goodsServiceFormDefaults,
  });

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = form;

  // Reset form when the panel opens or the edited item changes
  useEffect(() => {
    if (open) {
      reset(initialValues ?? goodsServiceFormDefaults);
    }
  }, [open, initialValues, reset]);

  const media = watch("media");
  const item = watch("item");
  const type = watch("type");
  const taxRate = watch("taxRate");
  const primaryUnit = watch("primaryUnit");
  const sellingPriceTaxMode = watch("sellingPriceTaxMode");
  const purchasePriceTaxMode = watch("purchasePriceTaxMode");
  const description = watch("description");

  const [processing, setProcessing] = useState(false);

  const nameLabel = type === "service" ? "Service Name" : "Product Name";

  // Sharing a name is allowed, but the shop lists both to buyers as if they were
  // two different things, so it is worth saying before the item is saved.
  const nameClash = !errors.item && !!isNameTaken?.(item ?? "");

  const set = (name: keyof GoodsServiceFormValues, value: string) =>
    setValue(name, value, { shouldDirty: true, shouldValidate: true });

  /**
   * The table's Taxable Value / Tax / Invoice Value / Total columns are not
   * fields of their own — like the reference, the panel only asks for a selling
   * price and a rate, and the four amounts fall out of those on save.
   */
  const submit = (data: GoodsServiceFormValues) => {
    // With no selling price there is nothing to derive from, so keep whatever
    // the item already carried rather than zeroing its columns on every save.
    const amounts =
      deriveAmounts(data.sellingPrice, data.sellingPriceTaxMode, data.taxRate) ?? {
        taxableValue: initialValues?.taxableValue || "0.00",
        tax: initialValues?.tax || "0.00",
        invoiceValue: initialValues?.invoiceValue || "0.00",
        total: initialValues?.total || "0.00",
      };

    onSubmit({ ...data, ...amounts });
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full gap-0 p-0 sm:max-w-3xl"
      >
        <form
          onSubmit={handleSubmit(submit)}
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* Header — close on the left, primary action on the right --------- */}
          <div className="flex shrink-0 items-center gap-3 border-b bg-background px-4 py-3 sm:px-6">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Close"
              className="-ml-1 shrink-0"
            >
              <X className="h-5 w-5" />
            </Button>
            <div className="min-w-0 flex-1">
              <SheetTitle className="font-display truncate text-xl font-bold">
                {title}
              </SheetTitle>
              <SheetDescription className="sr-only">
                {isEditing
                  ? "Update the line item details."
                  : "Add a line item with its media and values."}
              </SheetDescription>
            </div>
            <Button type="submit" disabled={processing} className="shrink-0">
              {isEditing ? "Save Changes" : "Add Item"}
            </Button>
          </div>

          {/* Section tab ---------------------------------------------------- */}
          <div className="shrink-0 border-b bg-background px-4 sm:px-6">
            <span className="inline-block border-b-2 border-primary px-1 pb-2.5 text-sm font-semibold text-primary">
              Details
            </span>
          </div>

          {/* Body ----------------------------------------------------------- */}
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-muted/40 p-4 sm:p-6">
            {/* Details ---------------------------------------------------- */}
            <section className="space-y-5 rounded-xl border bg-card p-4 shadow-elevation-1 sm:p-5">
              <div
                role="group"
                aria-label="Item type"
                className="inline-flex overflow-hidden rounded-lg border"
              >
                {(["product", "service"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setValue("type", option, { shouldDirty: true })}
                    aria-pressed={type === option}
                    className={`px-6 py-2 text-sm font-semibold capitalize transition-colors ${
                      type === option
                        ? "bg-primary text-primary-foreground"
                        : "bg-card text-foreground hover:bg-muted"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <RequiredLabel htmlFor="item">{nameLabel}</RequiredLabel>
                <Input id="item" placeholder="Enter Item Name" {...register("item")} />
                {errors.item && (
                  <p className="text-sm text-destructive">{errors.item.message}</p>
                )}
                {nameClash && (
                  <p className="text-sm text-amber-700 dark:text-amber-400">
                    Another item is already called “{item.trim()}”. Buyers will see
                    both in the shop.
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {/* Selling price + tax mode */}
                <div className="space-y-2">
                  <Label htmlFor="sellingPrice">Selling Price</Label>
                  <div className="flex items-center rounded-md border shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                    <span className="pl-3 text-sm text-muted-foreground">₹</span>
                    <Input
                      id="sellingPrice"
                      inputMode="decimal"
                      placeholder="Enter Selling Price"
                      className="border-0 shadow-none focus-visible:ring-0"
                      {...register("sellingPrice")}
                    />
                    <TaxModeSelect
                      label="Selling price tax mode"
                      value={sellingPriceTaxMode}
                      onChange={(mode) =>
                        setValue("sellingPriceTaxMode", mode, { shouldDirty: true })
                      }
                    />
                  </div>
                  <p className="text-xs font-medium text-muted-foreground">
                    {sellingPriceTaxMode === "with"
                      ? "Inclusive of Taxes"
                      : "Exclusive of Taxes"}
                  </p>
                  {errors.sellingPrice && (
                    <p className="text-sm text-destructive">
                      {errors.sellingPrice.message}
                    </p>
                  )}
                </div>

                {/* Tax % */}
                <div className="space-y-2">
                  <RequiredLabel htmlFor="taxRate" id="taxRate-label">
                    Tax %
                  </RequiredLabel>
                  <TaxRateSelect
                    id="taxRate"
                    labelId="taxRate-label"
                    value={taxRate}
                    onChange={(rate) => {
                      setValue("taxRate", rate, { shouldDirty: true });
                      // Only a 0% item has a GST treatment.
                      if (rate !== "0") setValue("gstTreatment", "", { shouldDirty: true });
                    }}
                  />
                  {taxRate === "0" ? (
                    <div className="space-y-1">
                      <Label htmlFor="gstTreatment" className="text-xs">
                        GST treatment at 0%
                      </Label>
                      <select
                        id="gstTreatment"
                        className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                        value={watch("gstTreatment") ?? ""}
                        onChange={(e) =>
                          setValue("gstTreatment", e.target.value as GoodsServiceFormValues["gstTreatment"], {
                            shouldDirty: true,
                          })
                        }
                      >
                        <option value="">Nil-rated (default)</option>
                        <option value="exempt">Exempt</option>
                        <option value="non_gst">Non-GST (outside GST)</option>
                      </select>
                      <p className="text-xs text-muted-foreground">
                        Copied onto invoice lines, for GSTR-1 table 8 and GSTR-3B 3.1(c)/(e).
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs font-medium text-primary">{taxBreakdown(Number(taxRate))}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="primaryUnit">Primary Unit</Label>
                  <UnitSelect
                    id="primaryUnit"
                    value={primaryUnit}
                    onChange={(code) => setValue("primaryUnit", code, {
                      shouldDirty: true,
                      shouldValidate: true,
                    })}
                  />
                  {errors.primaryUnit && (
                    <p className="text-sm text-destructive">
                      {errors.primaryUnit.message}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Additional information -------------------------------------- */}
            <div className="space-y-2">
              <SectionHeading hint="Optional">Additional Information</SectionHeading>
              <section className="grid gap-4 rounded-xl border bg-card p-4 shadow-elevation-1 sm:grid-cols-2 sm:p-5">
                <div className="space-y-2">
                  {/* Required here, unlike the reference — it is a table column. */}
                  <RequiredLabel htmlFor="hsn">HSN/SAC</RequiredLabel>
                  <Input
                    id="hsn"
                    inputMode="numeric"
                    placeholder="HSN/SAC"
                    className="font-mono"
                    {...register("hsn")}
                  />
                  <a
                    href={HSN_LOOKUP_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs text-primary underline-offset-2 hover:underline"
                  >
                    Click here to check GST approved HSN/SAC codes.
                  </a>
                  {errors.hsn && (
                    <p className="text-sm text-destructive">{errors.hsn.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="purchasePrice">Purchase Price</Label>
                  <div className="flex items-center rounded-md border shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                    <span className="pl-3 text-sm text-muted-foreground">₹</span>
                    <Input
                      id="purchasePrice"
                      inputMode="decimal"
                      placeholder="0.00"
                      className="border-0 shadow-none focus-visible:ring-0"
                      {...register("purchasePrice")}
                    />
                    <TaxModeSelect
                      label="Purchase price tax mode"
                      value={purchasePriceTaxMode}
                      onChange={(mode) =>
                        setValue("purchasePriceTaxMode", mode, { shouldDirty: true })
                      }
                    />
                  </div>
                  {errors.purchasePrice && (
                    <p className="text-sm text-destructive">
                      {errors.purchasePrice.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="barcode">Barcode</Label>
                  <div className="flex gap-2">
                    <Input
                      id="barcode"
                      inputMode="numeric"
                      placeholder="Barcode"
                      className="font-mono"
                      {...register("barcode")}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      className="shrink-0"
                      onClick={() =>
                        // 13 digits, the length of an EAN barcode.
                        set(
                          "barcode",
                          Array.from({ length: 13 }, () =>
                            Math.floor(Math.random() * 10)
                          ).join("")
                        )
                      }
                    >
                      <Wand2 className="mr-2 h-4 w-4" />
                      Auto Generate
                    </Button>
                  </div>
                  {errors.barcode && (
                    <p className="text-sm text-destructive">{errors.barcode.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="category">Category</Label>
                  {/* A datalist, not a select: the categories are suggestions, and
                      a new one can still be typed straight in. */}
                  <Input
                    id="category"
                    list="goods-service-categories"
                    placeholder={
                      categoryOptions.length > 0
                        ? "Select or type a category"
                        : "Category"
                    }
                    {...register("category")}
                  />
                  <datalist id="goods-service-categories">
                    {categoryOptions.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                  {errors.category && (
                    <p className="text-sm text-destructive">
                      {errors.category.message}
                    </p>
                  )}
                </div>

                <MediaField
                  type={type}
                  media={media}
                  onChange={(next) => setValue("media", next, { shouldDirty: true })}
                  processing={processing}
                  onProcessingChange={setProcessing}
                />

                {/* Description --------------------------------------------- */}
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="description">Description</Label>
                  <RichTextEditor
                    value={description}
                    onChange={(html) =>
                      setValue("description", html, { shouldDirty: true })
                    }
                    mentionsEnabled={false}
                    search={async () => ({ members: [], customers: [] })}
                    placeholder={`Add ${type} description here...`}
                    ariaLabel="Description"
                  />
                  {errors.description && (
                    <p className="text-sm text-destructive">
                      {errors.description.message}
                    </p>
                  )}
                </div>
              </section>
            </div>

            {/* A product's shelf answers all of this; a service has to say it. */}
            {type === "service" && <ServiceDetailsSection form={form} />}

            <MoreDetailsSection form={form} type={type} />
          </div>

          {/* Footer --------------------------------------------------------- */}
          <div className="flex shrink-0 items-center border-t bg-background px-4 py-3 sm:px-6">
            <Button type="submit" disabled={processing}>
              {isEditing ? "Save Changes" : "Add Item"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
