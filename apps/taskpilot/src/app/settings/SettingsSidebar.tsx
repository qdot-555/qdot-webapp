"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  ChevronDown,
  ExternalLink,
  LayoutGrid,
  Search,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  settingsNavSections,
  overviewItem,
  defaultExpandedSections,
  isRouteActive,
  filterNavItems,
  type NavItem,
  type NavSection,
} from "@/config/settings-navigation";

interface SettingsSidebarProps {
  className?: string;
  onNavigate?: () => void;
}

export default function SettingsSidebar({ className, onNavigate }: SettingsSidebarProps) {
  const pathname = usePathname();
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(
    defaultExpandedSections
  );

  const isSearching = searchQuery.trim().length > 0;
  const searchResults = useMemo(
    () => filterNavItems(searchQuery).filter((item) => item.href !== "/settings"),
    [searchQuery]
  );

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const handleLinkClick = () => {
    onNavigate?.();
  };

  const renderNavLink = (item: NavItem) => {
    const active = isRouteActive(item.href, pathname);
    const isExternal = item.external;

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={handleLinkClick}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
        className={cn(
          "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
          active
            ? "bg-primary/10 font-medium text-primary"
            : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
        aria-current={active ? "page" : undefined}
      >
        <span
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors",
            active
              ? "bg-primary/15 text-primary"
              : "bg-muted/60 text-muted-foreground group-hover:bg-muted"
          )}
        >
          <item.icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate">{item.title}</span>
        {isExternal ? (
          <ExternalLink
            className="h-3.5 w-3.5 shrink-0 opacity-50 group-hover:opacity-100"
            aria-hidden="true"
          />
        ) : null}
      </Link>
    );
  };

  const renderSection = (section: NavSection) => {
    const isExpanded = section.collapsible ? expandedSections[section.key] : true;

    return (
      <div key={section.key} className="space-y-1">
        {section.collapsible ? (
          <Button
            variant="ghost"
            onClick={() => toggleSection(section.key)}
            className="h-8 w-full justify-between px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:bg-transparent hover:text-foreground"
            aria-expanded={isExpanded}
          >
            <span>{section.title}</span>
            <ChevronDown
              className={cn(
                "h-4 w-4 transition-transform",
                isExpanded ? "rotate-0" : "-rotate-90"
              )}
              aria-hidden="true"
            />
          </Button>
        ) : (
          <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {section.title}
          </p>
        )}
        {isExpanded ? (
          <div className="space-y-0.5">{section.items.map(renderNavLink)}</div>
        ) : null}
      </div>
    );
  };

  return (
    <aside
      className={cn(
        "flex h-full flex-col bg-sidebar text-sidebar-foreground",
        className
      )}
    >
      {/* Back + brand */}
      <div className="border-b border-sidebar-border px-4 py-4">
        <Link
          href="/dashboard"
          onClick={handleLinkClick}
          className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to app
        </Link>
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
            <LayoutGrid className="h-4 w-4 text-primary" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold leading-tight">Settings</p>
            <p className="text-xs text-muted-foreground">TaskPilot workspace</p>
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="border-b border-sidebar-border px-3 py-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search settings…"
            className="h-9 border-sidebar-border bg-background/60 pl-9 pr-8 text-sm"
            aria-label="Search settings"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Navigation */}
      <nav
        className="flex-1 space-y-5 overflow-y-auto p-3"
        aria-label="Settings navigation"
        data-tour="settings-sidebar"
      >
        {!isSearching ? (
          <>
            <div className="space-y-0.5">
              {renderNavLink(overviewItem)}
            </div>
            {settingsNavSections.map(renderSection)}
          </>
        ) : searchResults.length > 0 ? (
          <div className="space-y-0.5">
            <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">
              {searchResults.length} result{searchResults.length === 1 ? "" : "s"}
            </p>
            {searchResults.map(renderNavLink)}
          </div>
        ) : (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            No settings match &ldquo;{searchQuery}&rdquo;
          </p>
        )}
      </nav>
    </aside>
  );
}
