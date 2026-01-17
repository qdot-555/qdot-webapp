import { LucideIcon } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Available max-width options for settings pages */
export type SettingsPageWidth = "sm" | "md" | "lg" | "xl" | "full";

const widthClasses: Record<SettingsPageWidth, string> = {
  sm: "max-w-2xl",
  md: "max-w-3xl",
  lg: "max-w-4xl",
  xl: "max-w-5xl",
  full: "max-w-full",
};

export interface SettingsPageLayoutProps {
  /** Optional icon to display in the card header */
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
}

/**
 * A consistent layout component for settings pages.
 * Provides a standard Card-based layout with configurable width.
 */
export default function SettingsPageLayout({
  icon: Icon,
  title,
  description,
  children,
  maxWidth = "md",
  className,
}: SettingsPageLayoutProps) {
  return (
    <div className={cn(widthClasses[maxWidth], "space-y-6", className)}>
      <Card>
        <CardHeader>
          {Icon ? (
            <div className="flex items-center gap-3">
              <Icon className="h-6 w-6 text-primary" />
              <div>
                <CardTitle>{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
              </div>
            </div>
          ) : (
            <>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </>
          )}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  );
}

