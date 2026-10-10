"use client";

import Link from "next/link";
import { ArrowRight, Building2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  personalSettingsNavSections,
  type NavItem,
} from "@/config/settings-navigation";
import { AppearanceSettings } from "@/components/theme/AppearanceSettings";
import { NotificationSettings } from "@/components/push/NotificationSettings";
import { APP_ROUTES } from "@/lib/app-routes";

export default function PersonalSettingsPage() {
  return (
    <div className="space-y-8">
      <section
        className="rounded-2xl border border-border/80 bg-gradient-to-br from-primary/[0.08] via-background to-background p-6 sm:p-8"
        data-tour="settings-hero"
      >
        <div className="max-w-2xl">
          <Badge variant="secondary" className="mb-3 gap-1">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Personal settings
          </Badge>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Your account
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Manage your profile and appearance. Team, customers, and company
            configuration live under Organization Settings for the active workspace.
          </p>
        </div>
      </section>

      <AppearanceSettings />
      <NotificationSettings />

      <section className="space-y-8" data-tour="settings-sections">
        {personalSettingsNavSections.map((section) => (
          <div key={section.key}>
            <div className="mb-4">
              <h3 className="text-base font-semibold">{section.title}</h3>
              {section.description ? (
                <p className="mt-1 text-sm text-muted-foreground">{section.description}</p>
              ) : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {section.items.map((item) => (
                <SettingsLinkCard key={item.href} item={item} />
              ))}
            </div>
          </div>
        ))}
      </section>

      <section>
        <Link
          href={APP_ROUTES.ORG_SETTINGS_HUB}
          className="group flex items-center gap-3 rounded-xl border border-border/80 bg-card p-4 shadow-sm transition-all hover:border-primary/30 hover:shadow-md"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">Organization Settings</p>
            <p className="text-sm text-muted-foreground">
              Team, customers, company profile, and integrations for the active organization
            </p>
          </div>
          <ArrowRight
            className="h-4 w-4 shrink-0 text-muted-foreground opacity-70 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          />
        </Link>
      </section>
    </div>
  );
}

function SettingsLinkCard({ item }: { item: NavItem }) {
  return (
    <Link
      href={item.href}
      className="group flex flex-col rounded-xl border border-border/80 bg-card p-4 shadow-sm transition-all hover:border-primary/30 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary/15">
          <item.icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <ArrowRight
          className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
          aria-hidden="true"
        />
      </div>
      <h4 className="mt-3 font-medium leading-snug">{item.title}</h4>
      {item.description ? (
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {item.description}
        </p>
      ) : null}
    </Link>
  );
}
