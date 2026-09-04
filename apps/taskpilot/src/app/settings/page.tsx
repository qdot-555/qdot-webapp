"use client";

import Link from "next/link";
import { ArrowRight, ExternalLink, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  settingsNavSections,
  organizationItems,
  type NavItem,
} from "@/config/settings-navigation";
import { AppearanceSettings } from "@/components/theme/AppearanceSettings";

const QUICK_START = organizationItems.slice(0, 3);

export default function SettingsPage() {
  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="rounded-2xl border border-border/80 bg-gradient-to-br from-primary/[0.08] via-background to-background p-6 sm:p-8" data-tour="settings-hero">
        <div className="max-w-2xl">
          <Badge variant="secondary" className="mb-3 gap-1">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Workspace settings
          </Badge>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Everything in one place
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Configure your account, organization, and operational modules. Use the sidebar search to jump to any setting.
          </p>
        </div>
      </section>

      <AppearanceSettings />

      {/* Quick start */}
      <section>
        <div className="mb-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Recommended
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Finish organization setup to unlock collaboration features
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {QUICK_START.map((item) => (
            <QuickStartCard key={item.href} item={item} />
          ))}
        </div>
      </section>

      {/* All sections */}
      <section className="space-y-8" data-tour="settings-sections">
        {settingsNavSections.map((section) => (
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
    </div>
  );
}

function SettingsLinkCard({ item }: { item: NavItem }) {
  const isExternal = item.external;

  return (
    <Link
      href={item.href}
      target={isExternal ? "_blank" : undefined}
      rel={isExternal ? "noopener noreferrer" : undefined}
      className="group flex flex-col rounded-xl border border-border/80 bg-card p-4 shadow-sm transition-all hover:border-primary/30 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary/15">
          <item.icon className="h-4 w-4" aria-hidden="true" />
        </span>
        {isExternal ? (
          <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground opacity-60" aria-hidden="true" />
        ) : (
          <ArrowRight
            className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          />
        )}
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

function QuickStartCard({ item }: { item: NavItem }) {
  return (
    <Link
      href={item.href}
      className="group flex items-center gap-3 rounded-xl border border-primary/20 bg-primary/[0.04] p-4 transition-colors hover:bg-primary/[0.08]"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <item.icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.title}</p>
        <p className="truncate text-xs text-muted-foreground">{item.description}</p>
      </div>
      <ArrowRight className="h-4 w-4 shrink-0 text-primary opacity-70" aria-hidden="true" />
    </Link>
  );
}
