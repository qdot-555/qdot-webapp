"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { ResolvedTemplate } from "@/lib/billing/templates";
import type { BillingDocument } from "@/lib/billing/types";
import { cn } from "@/lib/utils";
import { PrintableDocument } from "../PrintableDocument";
import { pageDimensions } from "./InvoiceSheet";

const PX_PER_MM = 96 / 25.4;

/**
 * A template drawn on a document at a reduced scale: the same component the
 * bill prints with, shrunk to the width of its box, cropped to one page.
 */
export function TemplatePreview({
  doc,
  template,
  className,
}: {
  doc: BillingDocument;
  template: ResolvedTemplate;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const page = pageDimensions(template.options.layout);
  const pageWidthPx = page.width * PX_PER_MM;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={box}
      aria-hidden
      className={cn("relative w-full overflow-hidden rounded-md border bg-white", className)}
      style={{ aspectRatio: `${page.width} / ${page.height}` }}
    >
      {width > 0 && (
        <div
          className="pointer-events-none absolute left-0 top-0 origin-top-left select-none"
          style={{ width: `${pageWidthPx}px`, transform: `scale(${width / pageWidthPx})` }}
        >
          <PrintableDocument doc={doc} template={template} />
        </div>
      )}
    </div>
  );
}
