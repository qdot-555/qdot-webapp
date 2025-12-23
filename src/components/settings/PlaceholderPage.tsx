import { LucideIcon, Construction } from "lucide-react";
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
}

/**
 * A reusable placeholder component for settings pages that are under development.
 * Displays a consistent "Under Development" message with customizable icon, title, and description.
 */
export default function PlaceholderPage({
  icon,
  title,
  description,
  featureMessage,
}: PlaceholderPageProps) {
  return (
    <SettingsPageLayout icon={icon} title={title} description={description}>
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <Construction className="h-12 w-12 text-muted-foreground mb-4" />
        <h3 className="text-lg font-medium text-foreground mb-2">
          Under Development
        </h3>
        <p className="text-sm text-muted-foreground max-w-md">
          {featureMessage}
        </p>
      </div>
    </SettingsPageLayout>
  );
}

