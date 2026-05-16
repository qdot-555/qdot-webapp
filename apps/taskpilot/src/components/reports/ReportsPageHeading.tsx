"use client";

import { usePathname } from "next/navigation";
import { getReportByHref } from "@/lib/reports/catalog";

/**
 * Renders the title and description of the report matching the current path.
 * Hidden on the hub (`/reports`) since the grid already provides context.
 */
export default function ReportsPageHeading() {
  const pathname = usePathname();
  const report = getReportByHref(pathname);
  if (!report) return null;

  const Icon = report.icon;
  return (
    <header className="space-y-1">
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
        <h2 className="text-lg font-semibold">{report.title}</h2>
      </div>
      <p className="text-sm text-muted-foreground">{report.description}</p>
    </header>
  );
}
