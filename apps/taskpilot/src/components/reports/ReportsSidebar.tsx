"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import { APP_ROUTES } from "@/lib/app-routes";
import type { OrgMembershipRole } from "@/lib/auth/roles";
import { getReportsForRole } from "@/lib/reports/catalog";
import { cn } from "@/lib/utils";

interface ReportsSidebarProps {
  /** Active org membership role, or `null` for workspace-only users. */
  role: OrgMembershipRole | null;
}

export default function ReportsSidebar({ role }: ReportsSidebarProps) {
  const pathname = usePathname();
  const reports = getReportsForRole(role);
  const isHubActive = pathname === APP_ROUTES.REPORTS;

  return (
    <aside className="w-full border-b border-sidebar-border bg-sidebar p-4 md:w-64 md:border-b-0 md:border-r" data-tour="reports-sidebar">
      <nav className="flex flex-wrap gap-2 md:flex-col" aria-label="Reports navigation">
        <SidebarLink
          href={APP_ROUTES.REPORTS}
          label="All reports"
          icon={LayoutGrid}
          active={isHubActive}
        />
        {reports.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <SidebarLink
              key={item.id}
              href={item.href}
              label={item.title}
              icon={item.icon}
              active={active}
            />
          );
        })}
      </nav>
    </aside>
  );
}

interface SidebarLinkProps {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
}

function SidebarLink({ href, label, icon: Icon, active }: SidebarLinkProps) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-accent",
        active ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground"
      )}
      aria-current={active ? "page" : undefined}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}
