"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { cn } from "@/lib/utils";
import { sampleDocument } from "@/lib/billing/sample";
import { resolveTemplate, type BillingSettings } from "@/lib/billing/settings";
import { TEMPLATE_ACTION_LABELS } from "@/lib/billing/template-labels";
import {
  isNameTaken,
  removeSavedTemplate,
  saveAsTemplate,
  withTemplateOptions,
} from "@/lib/billing/template-settings";
import {
  BASE_TEMPLATES,
  MAX_SAVED_TEMPLATES,
  baseTemplate,
  defaultTemplateOptions,
  isBaseTemplateId,
} from "@/lib/billing/templates";
import type { SellerSnapshot } from "@/lib/billing/types";
import { TemplatePreview } from "../templates/TemplatePreview";
import { TemplateOptionsForm } from "./TemplateOptionsForm";

interface CardInfo {
  id: string;
  name: string;
  description: string;
  saved: boolean;
}

/**
 * The fifteen base layouts and the organization's own templates, each drawn
 * with the print component itself, and the options of the one that is open.
 */
export function TemplatesTab({
  form,
  onChange,
  seller,
  readOnly,
}: {
  form: BillingSettings;
  onChange: (next: BillingSettings) => void;
  seller: SellerSnapshot;
  readOnly: boolean;
}) {
  const [openId, setOpenId] = useState(form.invoiceTemplate);
  const [naming, setNaming] = useState(false);
  const customizer = useRef<HTMLDivElement>(null);
  const sample = useMemo(() => sampleDocument({ ...seller, bank: form.bank }), [seller, form.bank]);

  // A saved template removed elsewhere in the form: fall back to the one in use.
  const open = form.savedTemplates.some((t) => t.id === openId) || isBaseTemplateId(openId) ? openId : form.invoiceTemplate;
  const openTemplate = resolveTemplate(form, open);
  const openSaved = form.savedTemplates.some((t) => t.id === open);

  const cards: CardInfo[] = [
    ...form.savedTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      description: `Built from ${baseTemplate(t.baseId).name}.`,
      saved: true,
    })),
    ...BASE_TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.description, saved: false })),
  ];

  const customize = (id: string) => {
    setOpenId(id);
    customizer.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{TEMPLATE_ACTION_LABELS.galleryIntro}</p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {cards.map((card) => {
          const inUse = form.invoiceTemplate === card.id;
          return (
            <div
              key={card.id}
              data-testid={`template-card-${card.id}`}
              className={cn(
                "flex flex-col rounded-xl border bg-card p-3 transition-shadow",
                open === card.id && "ring-2 ring-primary"
              )}
            >
              <button
                type="button"
                onClick={() => customize(card.id)}
                aria-label={`Open ${card.name}`}
                className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <TemplatePreview doc={sample} template={resolveTemplate(form, card.id)} />
              </button>
              <div className="mt-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{card.name}</div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{card.description}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {card.saved && <Badge variant="secondary">Mine</Badge>}
                  {inUse && (
                    <Badge>
                      <Check className="mr-0.5 h-3 w-3" aria-hidden /> In use
                    </Badge>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={inUse ? "secondary" : "default"}
                  disabled={readOnly || inUse}
                  onClick={() => onChange({ ...form, invoiceTemplate: card.id })}
                >
                  {TEMPLATE_ACTION_LABELS.use}
                </Button>
                <Button size="sm" variant="outline" onClick={() => customize(card.id)}>
                  Customize
                </Button>
                {card.saved && !readOnly && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="ml-auto h-8 w-8"
                    aria-label={`Delete ${card.name}`}
                    onClick={() => onChange(removeSavedTemplate(form, card.id))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div ref={customizer} className="scroll-mt-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">Customize {openTemplate.name}</h3>
            <p className="text-sm text-muted-foreground">
              {openSaved
                ? `Your template, built from ${baseTemplate(openTemplate.baseId).name}. Changes apply to it alone.`
                : "Changes apply to this base template. Save a copy to keep a version of your own."}
            </p>
          </div>
          {!readOnly && (
            <div className="flex gap-2">
              {!openSaved && (
                <Button
                  variant="ghost"
                  onClick={() => onChange(withTemplateOptions(form, open, defaultTemplateOptions(openTemplate.baseId)))}
                >
                  Reset to defaults
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => setNaming(true)}
                disabled={form.savedTemplates.length >= MAX_SAVED_TEMPLATES}
                title={
                  form.savedTemplates.length >= MAX_SAVED_TEMPLATES
                    ? `You can keep up to ${MAX_SAVED_TEMPLATES} templates.`
                    : undefined
                }
              >
                {TEMPLATE_ACTION_LABELS.saveAs}
              </Button>
            </div>
          )}
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <TemplateOptionsForm
            options={openTemplate.options}
            onChange={(options) => onChange(withTemplateOptions(form, open, options))}
            disabled={readOnly}
          />
          <div className="lg:sticky lg:top-4">
            <TemplatePreview doc={sample} template={openTemplate} className="shadow-sm" />
            <p className="mt-2 text-xs text-muted-foreground">
              A sample invoice with your company details. Every invoice prints this way once it uses this template.
            </p>
          </div>
        </div>
      </div>

      <SaveAsDialog
        open={naming}
        onOpenChange={setNaming}
        form={form}
        fromName={openTemplate.name}
        onSave={(name) => {
          const result = saveAsTemplate(form, open, name);
          onChange(result.settings);
          setOpenId(result.id);
          setNaming(false);
        }}
      />
    </div>
  );
}

function SaveAsDialog({
  open,
  onOpenChange,
  form,
  fromName,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: BillingSettings;
  fromName: string;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return setError("Give the template a name.");
    if (trimmed.length > 40) return setError("A template name is at most 40 characters.");
    if (isNameTaken(form, trimmed)) return setError(`A template named ${trimmed} already exists.`);
    onSave(trimmed);
    setName("");
    setError(null);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setName("");
          setError(null);
        }
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{TEMPLATE_ACTION_LABELS.saveAs}</DialogTitle>
          <DialogDescription>
            A copy of {fromName} with its current options. Later changes to {fromName} leave your copy alone.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="block text-sm font-medium">
            {TEMPLATE_ACTION_LABELS.name}
            <Input
              className="mt-1"
              autoFocus
              maxLength={40}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          </label>
          {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
          <DialogFooter className="mt-4">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Save template</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
