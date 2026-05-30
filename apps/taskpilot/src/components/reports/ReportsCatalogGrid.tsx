import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { OrgMembershipRole } from "@/lib/auth/roles";
import { getReportsForRole } from "@/lib/reports/catalog";

interface ReportsCatalogGridProps {
  /** Active org membership role, or `null` for workspace-only users. */
  role: OrgMembershipRole | null;
}

/**
 * Card grid that enumerates every report available to the user. Single source
 * of truth is `REPORT_CATALOG` so adding a new report wires both the hub and
 * the sidebar automatically.
 */
export default function ReportsCatalogGrid({ role }: ReportsCatalogGridProps) {
  const reports = getReportsForRole(role);

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-tour="reports-catalog">
      {reports.map((item) => {
        const Icon = item.icon;
        return (
          <Link key={item.id} href={item.href} className="group focus:outline-none">
            <Card className="h-full border-primary/15 transition-colors group-hover:border-primary/30 group-hover:bg-primary/5 group-focus-visible:ring-2 group-focus-visible:ring-ring">
              <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                <span className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <CardTitle className="flex flex-1 items-center justify-between text-base">
                  <span>{item.title}</span>
                  <ChevronRight
                    className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {item.description}
              </CardContent>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}
