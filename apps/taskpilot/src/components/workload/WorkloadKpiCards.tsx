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
              "overflow-hidden border-primary/15",
              card.tone === "danger" &&
                "border-red-200 bg-red-50/50 dark:border-red-500/30 dark:bg-red-500/10",
              card.tone === "warning" &&
                "border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/10",
              !card.tone && "bg-primary/[0.03]"
            )}
          >
            <CardContent className="space-y-3 pt-6">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-muted-foreground">{card.label}</span>
                <Icon className={cn("h-4 w-4", card.tone ? "text-muted-foreground" : "text-primary")} />
              </div>
              <div className={cn("text-3xl font-semibold tracking-tight", !card.tone && "text-primary")}>{card.value}</div>
              <p className="text-xs text-muted-foreground">{card.helper}</p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
