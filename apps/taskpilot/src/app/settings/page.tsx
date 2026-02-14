import Link from "next/link";
import { Settings, ChevronRight } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import {
  settingsNavSections,
  type NavItem,
} from "@/config/settings-navigation";

/**
 * Settings Overview Page
 * Displays a dashboard of all available settings sections
 */
export default function SettingsPage() {
  // Filter out the "Navigation" section (Home, Boards) as those aren't settings
  const settingsSections = settingsNavSections.filter(
    (section) => section.key !== "navigation"
  );

  return (
    <div className="max-w-5xl">
      {/* Welcome Header */}
      <div className="mb-6">
        <div className="flex items-center gap-3">
          <Settings className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
            <p className="text-sm text-muted-foreground">
              Manage your account, organization, and application preferences
            </p>
          </div>
        </div>
      </div>

      {/* Settings Sections Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 mb-6">
        {settingsSections.map((section) => (
          <SettingsSectionCard
            key={section.key}
            title={section.title}
            icon={section.icon}
            items={section.items}
          />
        ))}
      </div>

      {/* Quick Tips Section */}
      <Card className="border-dashed">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-muted-foreground">Quick Tips</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <ul className="grid gap-3 text-sm text-muted-foreground md:grid-cols-2">
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1 w-1 rounded-full bg-primary flex-shrink-0" />
              Use the sidebar to navigate between different settings sections
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1 w-1 rounded-full bg-primary flex-shrink-0" />
              Organization settings affect all team members
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1 w-1 rounded-full bg-primary flex-shrink-0" />
              Keep your profile information up to date for better collaboration
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1 w-1 rounded-full bg-primary flex-shrink-0" />
              Regularly review your security settings and update your password
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Card component for each settings section
 */
function SettingsSectionCard({
  title,
  icon: Icon,
  items,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  items: NavItem[];
}) {
  return (
    <Card className="group hover:shadow-md transition-shadow">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          {Icon && <Icon className="h-4 w-4 text-primary" />}
          <CardTitle className="text-base">{title}</CardTitle>
        </div>
        <CardDescription className="text-xs">
          {items.length} {items.length === 1 ? "option" : "options"} available
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.href || item.title}>
              {item.href ? (
                <Link
                  href={item.href}
                  className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors group/item"
                >
                  <div className="flex items-center gap-2">
                    <item.icon className="h-4 w-4" />
                    <span>{item.title}</span>
                  </div>
                  <ChevronRight className="h-3 w-3 opacity-0 group-hover/item:opacity-100 transition-opacity" />
                </Link>
              ) : (
                <span className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
                  <item.icon className="h-4 w-4" />
                  <span>{item.title}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

