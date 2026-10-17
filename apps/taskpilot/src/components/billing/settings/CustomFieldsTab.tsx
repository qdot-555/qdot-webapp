"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  CUSTOM_FIELD_LIBRARY,
  CUSTOM_FIELD_PLACEMENTS,
  CUSTOM_FIELD_PLACEMENT_LABELS,
  CUSTOM_FIELD_TYPES,
  CUSTOM_FIELD_TYPE_LABELS,
  MAX_CUSTOM_FIELDS,
  customFieldDefinitionSchema,
  customFieldListSchema,
  newCustomFieldId,
  normalizeLabel,
  type CustomFieldDefinition,
} from "@/lib/billing/custom-fields";
import { SettingsSection, SwitchRow, selectClass } from "./controls";

const sameField = (a: Pick<CustomFieldDefinition, "label" | "placement">, b: typeof a) =>
  a.placement === b.placement && normalizeLabel(a.label) === normalizeLabel(b.label);

/** The first problem with a list of definitions, or null. */
function listProblem(list: CustomFieldDefinition[]): string | null {
  const parsed = customFieldListSchema.safeParse(list);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Check the custom fields.");
}

export function CustomFieldsTab({
  fields,
  onChange,
  readOnly,
}: {
  fields: CustomFieldDefinition[];
  onChange: (fields: CustomFieldDefinition[]) => void;
  readOnly: boolean;
}) {
  const [editing, setEditing] = useState<CustomFieldDefinition | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const full = fields.length >= MAX_CUSTOM_FIELDS;

  const apply = (next: CustomFieldDefinition[]) => {
    const problem = listProblem(next);
    if (problem) {
      setError(problem);
      return false;
    }
    setError(null);
    onChange(next);
    return true;
  };

  const toggleLibrary = (preset: (typeof CUSTOM_FIELD_LIBRARY)[number], on: boolean) => {
    if (on) apply([...fields, { ...preset, id: newCustomFieldId(preset.label), enabled: true }]);
    else apply(fields.filter((f) => !sameField(f, preset)));
  };

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Suggested fields"
        description="Facts buyers often ask to see on a bill. Switch one on to add it; nothing is added until you do."
      >
        <div className="grid gap-x-8 md:grid-cols-2">
          {CUSTOM_FIELD_LIBRARY.map((preset) => (
            <SwitchRow
              key={preset.label}
              label={preset.label}
              hint={`${CUSTOM_FIELD_TYPE_LABELS[preset.type]} · ${CUSTOM_FIELD_PLACEMENT_LABELS[preset.placement]}`}
              checked={fields.some((f) => sameField(f, preset))}
              onChange={(on) => toggleLibrary(preset, on)}
              disabled={readOnly || (full && !fields.some((f) => sameField(f, preset)))}
            />
          ))}
        </div>
      </SettingsSection>

      <SettingsSection
        title="Your custom fields"
        description={`Up to ${MAX_CUSTOM_FIELDS}. An issued invoice keeps the label it was issued with, even after a rename.`}
        action={
          !readOnly && (
            <Button size="sm" onClick={() => setEditing("new")} disabled={full}>
              <Plus className="mr-1 h-4 w-4" /> Add custom field
            </Button>
          )
        }
      >
        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">No custom fields yet.</p>
        ) : (
          <ul className="divide-y">
            {fields.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{f.label}</div>
                  <div className="mt-0.5 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                    <span>{CUSTOM_FIELD_TYPE_LABELS[f.type]}</span>
                    <span>·</span>
                    <span>{CUSTOM_FIELD_PLACEMENT_LABELS[f.placement]}</span>
                    {f.printOnInvoice && <Badge variant="outline">Prints</Badge>}
                    {f.requiredBeforeIssue && <Badge variant="outline">Required before issue</Badge>}
                  </div>
                </div>
                <Switch
                  aria-label={`${f.label} on invoices`}
                  checked={f.enabled}
                  disabled={readOnly}
                  onCheckedChange={(on) => apply(fields.map((x) => (x.id === f.id ? { ...x, enabled: on } : x)))}
                />
                {!readOnly && (
                  <>
                    <Button size="icon" variant="ghost" aria-label={`Edit ${f.label}`} onClick={() => setEditing(f)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${f.label}`}
                      onClick={() => apply(fields.filter((x) => x.id !== f.id))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      </SettingsSection>

      {editing && (
        <FieldDialog
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(def) => {
            const next =
              editing === "new" ? [...fields, def] : fields.map((x) => (x.id === def.id ? def : x));
            const problem = listProblem(next);
            if (problem) return problem;
            onChange(next);
            setError(null);
            setEditing(null);
            return null;
          }}
        />
      )}
    </div>
  );
}

function FieldDialog({
  initial,
  onClose,
  onSave,
}: {
  initial: CustomFieldDefinition | null;
  onClose: () => void;
  /** Returns a problem to show, or null when saved. */
  onSave: (def: CustomFieldDefinition) => string | null;
}) {
  const [draft, setDraft] = useState<CustomFieldDefinition>(
    initial ?? {
      id: "",
      label: "",
      type: "text",
      placement: "document",
      options: [],
      printOnInvoice: true,
      requiredBeforeIssue: false,
      defaultValue: "",
      enabled: true,
    }
  );
  const [choices, setChoices] = useState(draft.options.join("\n"));
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof CustomFieldDefinition>(key: K, value: CustomFieldDefinition[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const submit = () => {
    const options = draft.type === "dropdown" ? choices.split("\n").map((c) => c.trim()).filter(Boolean) : [];
    const candidate = { ...draft, id: draft.id || newCustomFieldId(draft.label), options };
    const parsed = customFieldDefinitionSchema.safeParse(candidate);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the field.");
    setError(onSave(parsed.data));
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? `Edit ${initial.label}` : "Add custom field"}</DialogTitle>
          <DialogDescription>Shown in the invoice editor, and on the bill when it prints.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="block text-sm font-medium">
            Label
            <Input className="mt-1" autoFocus maxLength={40} value={draft.label} onChange={(e) => set("label", e.target.value)} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Type
              <select
                className={selectClass}
                value={draft.type}
                onChange={(e) => set("type", e.target.value as CustomFieldDefinition["type"])}
              >
                {CUSTOM_FIELD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {CUSTOM_FIELD_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              Placement
              <select
                className={selectClass}
                value={draft.placement}
                onChange={(e) => set("placement", e.target.value as CustomFieldDefinition["placement"])}
              >
                {CUSTOM_FIELD_PLACEMENTS.map((p) => (
                  <option key={p} value={p}>
                    {CUSTOM_FIELD_PLACEMENT_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {draft.type === "dropdown" && (
            <label className="block text-sm font-medium">
              Choices
              <Textarea className="mt-1" rows={4} value={choices} onChange={(e) => setChoices(e.target.value)} />
              <span className="mt-1 block text-xs font-normal text-muted-foreground">One choice per line.</span>
            </label>
          )}
          <label className="block text-sm font-medium">
            Default value
            <Input
              className="mt-1"
              type={draft.type === "date" ? "date" : draft.type === "number" ? "number" : "text"}
              value={draft.defaultValue}
              onChange={(e) => set("defaultValue", e.target.value)}
            />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">Optional. Filled in on new invoices.</span>
          </label>
          <div className="divide-y rounded-md border px-3">
            <SwitchRow label="Print on invoice" checked={draft.printOnInvoice} onChange={(c) => set("printOnInvoice", c)} />
            <SwitchRow
              label="Required before issue"
              checked={draft.requiredBeforeIssue}
              onChange={(c) => set("requiredBeforeIssue", c)}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save field</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
