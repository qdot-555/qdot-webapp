import { LucideIcon, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import SettingsPageLayout from "./SettingsPageLayout";

export interface PlaceholderPageProps {
  /** The icon to display in the card header */
  icon: LucideIcon;
  /** The title of the settings page */
  title: string;
  /** Brief description shown below the title */
  description: string;
  /** Message describing what feature is being developed */
  featureMessage: string;
  /** Optional planned capabilities shown as a checklist */
  plannedFeatures?: string[];
}

const DEFAULT_PLANNED = [
  "Create, edit, and archive records",
  "Search, filter, and bulk actions",
  "Export and audit history",
];

/**
 * Placeholder for settings modules still under development.
 */
export default function PlaceholderPage({
  icon: Icon,
  title,
  description,
  featureMessage,
  plannedFeatures = DEFAULT_PLANNED,
}: PlaceholderPageProps) {
  return (
    <SettingsPageLayout title={title} description={description} maxWidth="lg" dataTourId="settings-wip-content">
      <div className="grid gap-8 lg:grid-cols-[1fr,minmax(0,280px)] lg:items-start">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Coming soon
          </div>

          <div>
            <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {featureMessage}
            </p>
          </div>

          <ul className="space-y-3">
            {plannedFeatures.map((feature) => (
              <li key={feature} className="flex items-start gap-3 text-sm">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                <span className="text-muted-foreground">{feature}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-dashed border-border bg-muted/30 p-5">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-background shadow-sm">
              <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-medium">Preview</p>
              <Badge variant="secondary" className="mt-1 text-[10px]">
                In design
              </Badge>
            </div>
          </div>

          <div className="space-y-3">
            <div className="h-9 rounded-md bg-background/80" />
            <div className="grid grid-cols-2 gap-2">
              <div className="h-16 rounded-md bg-background/60" />
              <div className="h-16 rounded-md bg-background/60" />
            </div>
            <div className="h-24 rounded-md bg-background/50" />
          </div>

          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            We&apos;re building this module to match the rest of TaskPilot. Check back in an upcoming release.
          </p>
        </div>
      </div>
    </SettingsPageLayout>
  );
}
