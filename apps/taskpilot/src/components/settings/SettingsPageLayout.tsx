import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Available max-width options for settings pages */
export type SettingsPageWidth = "sm" | "md" | "lg" | "xl" | "full";

/** `plain` drops the outer card — use for forms and data-heavy pages */
export type SettingsPageVariant = "card" | "plain";

const widthClasses: Record<SettingsPageWidth, string> = {
  sm: "max-w-2xl",
  md: "max-w-3xl",
  lg: "max-w-4xl",
  xl: "max-w-5xl",
  full: "max-w-full",
};

export interface SettingsPageLayoutProps {
  /** Optional icon — shown when `showHeader` is true */
  icon?: LucideIcon;
  /** The title of the settings page */
  title: string;
  /** Brief description shown below the title */
  description: string;
  /** Page content */
  children: React.ReactNode;
  /** Max width of the page container (default: "md" = max-w-3xl) */
  maxWidth?: SettingsPageWidth;
  /** Additional className for the container */
  className?: string;
  /** Optional actions aligned to the header row */
  actions?: React.ReactNode;
  /** When false, title/description are omitted (layout header handles them) */
  showHeader?: boolean;
  /** `plain` renders content directly without an outer card wrapper */
  variant?: SettingsPageVariant;
  /** Tour anchor id for contextual product tour (defaults to settings-page-content). */
  dataTourId?: string;
}

/**
 * Consistent content shell for settings pages.
 * Page title and breadcrumbs are provided by SettingsLayoutClient; this component
 * focuses on content width, optional inline headers, and section spacing.
 */
export default function SettingsPageLayout({
  icon: Icon,
  title,
  description,
  children,
  maxWidth = "md",
  className,
  actions,
  showHeader = false,
  variant = "card",
  dataTourId = "settings-page-content",
}: SettingsPageLayoutProps) {
  return (
    <div
      className={cn(widthClasses[maxWidth], "space-y-6", className)}
      data-tour={dataTourId}
    >
      {showHeader ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-4">
            {Icon ? (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
              </span>
            ) : null}
            <div>
              <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </div>
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}

      {variant === "plain" ? (
        children
      ) : (
        <div className="rounded-xl border border-border/80 bg-card shadow-sm">
          <div className="p-5 sm:p-6 lg:p-8">{children}</div>
        </div>
      )}
    </div>
  );
}
