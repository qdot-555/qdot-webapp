import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import type { LayoutOptions } from "@/lib/billing/templates";
import type { SheetModel } from "./model";

const PAPER_MM: Record<LayoutOptions["paperSize"], { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
};

const FONT_PX: Record<LayoutOptions["fontSize"], number> = { small: 10.5, normal: 12, large: 13.5 };

/** The page in millimetres, turned for landscape. */
export function pageDimensions(layout: LayoutOptions) {
  const paper = PAPER_MM[layout.paperSize];
  return layout.orientation === "landscape" ? { width: paper.height, height: paper.width } : paper;
}

/** The @page rule a printout of this layout needs: paper, orientation and margins. */
export function pageCss(layout: LayoutOptions) {
  return `@page { size: ${layout.paperSize} ${layout.orientation}; margin: ${layout.marginTop}mm ${layout.marginRight}mm ${layout.marginBottom}mm ${layout.marginLeft}mm; }`;
}

/**
 * The paper every layout is drawn on. On screen the margins are padding; in
 * print they come from the @page rule, so each page gets them. With "Repeat
 * header on each page" the header sits in a table head, which browsers print
 * again at the top of every page.
 */
export function InvoiceSheet({
  m,
  header,
  children,
  className,
}: {
  m: SheetModel;
  header: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const layout = m.options.layout;
  const page = pageDimensions(layout);
  const style = {
    maxWidth: `${page.width}mm`,
    padding: `${layout.marginTop}mm ${layout.marginRight}mm ${layout.marginBottom}mm ${layout.marginLeft}mm`,
    fontSize: `${FONT_PX[layout.fontSize]}px`,
    "--accent": m.accent,
  } as CSSProperties;

  return (
    <div
      data-template={m.baseId}
      style={style}
      className={cn(
        "billing-sheet relative mx-auto w-full overflow-hidden rounded-xl border bg-white leading-snug text-neutral-900 shadow-sm",
        className
      )}
    >
      {m.watermark && (
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-[30deg] select-none whitespace-nowrap text-[6em] font-bold uppercase text-neutral-900/[0.06]">
            {m.watermark}
          </span>
        </div>
      )}
      {layout.repeatHeader ? (
        <table className="relative w-full border-collapse">
          <thead>
            <tr>
              <td className="p-0">{header}</td>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="p-0">{children}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <div className="relative">
          {header}
          {children}
        </div>
      )}
    </div>
  );
}
