"use client";

import { AlertTriangle, BriefcaseBusiness, Clock3, Sparkles, Target, UserRoundX } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { WorkloadSuccessResponse } from "@/lib/workload/types";

const cardIcons = {
  totalAssigned: BriefcaseBusiness,
  overdue: AlertTriangle,
  dueWithin7Days: Clock3,
  unassigned: UserRoundX,
  highPriority: Sparkles,
  capacityRisk: Target,
} as const;

export function WorkloadKpiCards({ data }: { data: WorkloadSuccessResponse }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
      {data.summary.cards.map((card) => {
        const Icon = cardIcons[card.key];
        return (
          <Card
            key={card.key}
            className={cn(
              "overflow-hidden",
              card.tone === "danger" && "border-red-200 bg-red-50/50 dark:border-red-900/50 dark:bg-red-950/10",
              card.tone === "warning" &&
                "border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/10"
            )}
          >
            <CardContent className="space-y-3 pt-6">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-muted-foreground">{card.label}</span>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="text-3xl font-semibold tracking-tight">{card.value}</div>
              <p className="text-xs text-muted-foreground">{card.helper}</p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
