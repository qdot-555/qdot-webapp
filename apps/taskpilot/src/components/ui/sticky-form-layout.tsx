"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface StickyFormLayoutProps {
  /** Form content that will be scrollable */
  children: React.ReactNode;
  /** Action buttons (Save, Cancel, etc.) that will stick to bottom */
  actions: React.ReactNode;
  /**
   * When true, fills a flex parent so actions stay visible at the bottom while
   * only the form body scrolls. Parent must use flex column + min-h-0 + height cap.
   */
  fillParent?: boolean;
  /**
   * Optional max-height for an independently scrollable body when not using
   * `fillParent`. Prefer omitting this inside page shells that already scroll
   * (e.g. settings `main`) to avoid nested scrollbars — use sticky actions instead.
   */
  maxHeight?: string;
  /** Additional className for the container */
  className?: string;
  /** Additional className for the content area */
  contentClassName?: string;
  /** Additional className for the actions area */
  actionsClassName?: string;
  /** Whether to show a border/shadow on the sticky actions */
  showActionsBorder?: boolean;
}

/**
 * A layout component that provides a scrollable content area with sticky action buttons.
 * Use this for forms where Save/Cancel buttons should always be visible.
 * 
 * @example
 * ```tsx
 * <StickyFormLayout
 *   actions={
 *     <div className="flex gap-2 justify-end">
 *       <Button variant="outline" onClick={onCancel}>Cancel</Button>
 *       <Button type="submit">Save Changes</Button>
 *     </div>
 *   }
 * >
 *   <form>... form fields ...</form>
 * </StickyFormLayout>
 * ```
 */
export function StickyFormLayout({
  children,
  actions,
  fillParent = false,
  maxHeight,
  className,
  contentClassName,
  actionsClassName,
  showActionsBorder = true,
}: StickyFormLayoutProps) {
  // Only create an inner scroll region when filling a capped parent, or when
  // an explicit maxHeight is requested. Otherwise the page shell scrolls once
  // and actions stay visible via CSS sticky.
  const scrollBody = fillParent || Boolean(maxHeight);

  return (
    <div
      className={cn(
        "flex flex-col",
        fillParent && "min-h-0 flex-1",
        className
      )}
    >
      {/* Content — inner padding keeps focus rings from clipping at edges.
          `relative` makes this the containing block for visually-hidden
          absolutely-positioned descendants (e.g. Radix Select's native
          <select>), so the scroll region clips them instead of letting them
          anchor to <html> and inflate document height. */}
      <div
        className={cn(
          "relative flex-1 px-1.5 py-1 -mx-1.5",
          scrollBody && "overflow-y-auto overscroll-contain",
          fillParent && "min-h-0",
          contentClassName
        )}
        style={!fillParent && maxHeight ? { maxHeight } : undefined}
      >
        {children}
      </div>

      {/* Action buttons — pinned in fillParent mode, sticky otherwise */}
      <div
        className={cn(
          "bg-background pt-4 pb-2",
          fillParent ? "mt-0 shrink-0" : "sticky bottom-0 mt-4",
          showActionsBorder && "border-t",
          actionsClassName
        )}
      >
        {actions}
      </div>
    </div>
  );
}

export interface FormActionsProps {
  /** Primary action button (usually Submit/Save) */
  primaryAction: React.ReactNode;
  /** Secondary action button (usually Cancel) */
  secondaryAction?: React.ReactNode;
  /** Additional className */
  className?: string;
  /** Alignment of buttons: "end" (default), "start", "center", "between" */
  align?: "end" | "start" | "center" | "between";
}

/**
 * A standardized container for form action buttons.
 * Provides consistent spacing and alignment.
 */
export function FormActions({
  primaryAction,
  secondaryAction,
  className,
  align = "end",
}: FormActionsProps) {
  const alignClasses = {
    end: "justify-end",
    start: "justify-start",
    center: "justify-center",
    between: "justify-between",
  };

  return (
    <div className={cn("flex gap-3", alignClasses[align], className)}>
      {secondaryAction}
      {primaryAction}
    </div>
  );
}

export default StickyFormLayout;

