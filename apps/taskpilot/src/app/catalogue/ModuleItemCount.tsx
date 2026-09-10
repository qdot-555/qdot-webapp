"use client";

import { useItems } from "./products-and-services/items-store";

/**
 * How much is already in a module, shown on its card in the Catalogue.
 *
 * Nothing renders at zero: the items live in browser storage, so the server
 * render always starts empty and a "no items" line would flash on a catalogue
 * that is not actually empty.
 */
export default function ModuleItemCount({ moduleId }: { moduleId: string }) {
  const items = useItems();

  if (moduleId !== "products-and-services" || items.length === 0) return null;

  return (
    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      {items.length} {items.length === 1 ? "item" : "items"}
    </span>
  );
}
