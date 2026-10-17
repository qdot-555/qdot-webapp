/**
 * Edits to the templates in billing settings: a base template's options, a
 * saved template's own copy, saving a new one from either, and removing one.
 * Each returns new settings and leaves the input alone.
 */

import { DEFAULT_TEMPLATE_ID, newSavedTemplateId, type TemplateOptions } from "./templates";
import { resolveTemplate, type BillingSettings } from "./settings";

/** The options a template prints with now: a saved one's own, or the base's as customised. */
export function templateOptionsOf(settings: BillingSettings, id: string): TemplateOptions {
  return resolveTemplate(settings, id).options;
}

/** New options on one template only: a saved template's copy, or that base's. */
export function withTemplateOptions(settings: BillingSettings, id: string, options: TemplateOptions): BillingSettings {
  if (settings.savedTemplates.some((t) => t.id === id)) {
    return {
      ...settings,
      savedTemplates: settings.savedTemplates.map((t) => (t.id === id ? { ...t, options } : t)),
    };
  }
  const { baseId } = resolveTemplate(settings, id);
  return { ...settings, templateOptions: { ...settings.templateOptions, [baseId]: options } };
}

/**
 * A copy of a template under a new name: the same base layout and a full copy
 * of its options now, so later changes to either one leave the other alone.
 */
export function saveAsTemplate(
  settings: BillingSettings,
  fromId: string,
  name: string
): { settings: BillingSettings; id: string } {
  const from = resolveTemplate(settings, fromId);
  const id = newSavedTemplateId();
  const options = structuredClone(from.options);
  return {
    id,
    settings: {
      ...settings,
      savedTemplates: [...settings.savedTemplates, { id, name: name.trim(), baseId: from.baseId, options }],
    },
  };
}

/** A saved template removed. Invoices that used it go back to Classic; issued ones keep their copy. */
export function removeSavedTemplate(settings: BillingSettings, id: string): BillingSettings {
  return {
    ...settings,
    savedTemplates: settings.savedTemplates.filter((t) => t.id !== id),
    invoiceTemplate: settings.invoiceTemplate === id ? DEFAULT_TEMPLATE_ID : settings.invoiceTemplate,
  };
}

export function isNameTaken(settings: BillingSettings, name: string, exceptId?: string): boolean {
  const key = name.trim().toLowerCase();
  return settings.savedTemplates.some((t) => t.id !== exceptId && t.name.trim().toLowerCase() === key);
}
