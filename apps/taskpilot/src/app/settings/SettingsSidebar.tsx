"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronRight, LayoutGrid } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  settingsNavSections,
  defaultExpandedSections,
  isRouteActive,
  type NavItem,
} from "@/config/settings-navigation";

interface SettingsSidebarProps {
  className?: string;
  onNavigate?: () => void;
}

export default function SettingsSidebar({ className, onNavigate }: SettingsSidebarProps) {
  const pathname = usePathname();
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(defaultExpandedSections);

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const handleLinkClick = () => {
    onNavigate?.();
  };

  const renderNavItems = (items: NavItem[]) =>
    items.map((item) => (
      <Link
        key={item.title}
        href={item.href!}
        onClick={handleLinkClick}
        className={cn(
          "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
          isRouteActive(item.href!, pathname)
            ? "bg-primary text-primary-foreground"
            : "text-foreground hover:bg-muted"
        )}
      >
        <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{item.title}</span>
      </Link>
    ));

  const renderSection = (key: string, title: string, items: NavItem[]) => (
    <div key={key} className="mb-3">
      <p className="px-3 mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">
        {title}
      </p>
      {renderNavItems(items)}
    </div>
  );

  const renderExpandableSection = (
    key: string,
    title: string,
    items: NavItem[],
    icon?: React.ComponentType<{ className?: string }>
  ) => {
    const Icon = icon;
    return (
      <div key={key} className="mb-3">
        <Button
          variant="ghost"
          onClick={() => toggleSection(key)}
          className={cn(
            "w-full justify-between px-3 py-2 h-auto text-xs font-medium uppercase tracking-wider",
            "text-muted-foreground hover:text-foreground hover:bg-transparent"
          )}
          aria-expanded={expandedSections[key]}
        >
          <span className="flex items-center gap-2">
            {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
            {title}
          </span>
          {expandedSections[key] ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
        </Button>
        {expandedSections[key] && (
          <div className="mt-1 space-y-1 pl-2">{renderNavItems(items)}</div>
        )}
      </div>
    );
  };

  return (
    <aside
      className={cn(
        "flex flex-col h-full bg-sidebar text-sidebar-foreground",
        className
      )}
    >
      {/* Sidebar Header */}
      <div className="flex items-center h-14 px-4 border-b border-sidebar-border">
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold">
          <LayoutGrid className="h-5 w-5 text-primary" />
          <span>TaskPilot</span>
        </Link>
      </div>

      {/* Navigation - Driven by config */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Settings navigation">
        {settingsNavSections.map((section) =>
          section.expandable
            ? renderExpandableSection(section.key, section.title, section.items, section.icon)
            : renderSection(section.key, section.title, section.items)
        )}
      </nav>
    </aside>
  );
}

