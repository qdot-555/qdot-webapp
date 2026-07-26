"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, Home, LayoutGrid, ShieldX, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export type AccessDeniedTone = "danger" | "warning";

export interface AccessDeniedAction {
  readonly href: string;
  readonly label: string;
  readonly icon?: LucideIcon;
  readonly variant?: "default" | "outline" | "secondary" | "ghost";
}

export interface AccessDeniedProps {
  readonly title: string;
  readonly description: ReactNode;
  readonly hint?: ReactNode;
  readonly tone?: AccessDeniedTone;
  readonly icon?: "shield" | "alert";
  readonly primaryAction?: AccessDeniedAction;
  readonly secondaryAction?: AccessDeniedAction;
}

const toneIconClass: Record<AccessDeniedTone, string> = {
  danger: "bg-destructive/10 text-destructive",
  warning: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
};

/**
 * Full-page access denial card used when a deep link targets a resource
 * the signed-in user cannot open (board, task, organization, etc.).
 */
export function AccessDenied({
  title,
  description,
  hint,
  tone = "danger",
  icon = "shield",
  primaryAction = {
    href: "/dashboard",
    label: "Go to Dashboard",
    icon: Home,
  },
  secondaryAction,
}: AccessDeniedProps) {
  const Icon = icon === "alert" ? AlertCircle : ShieldX;
  const PrimaryIcon = primaryAction.icon ?? Home;
  const SecondaryIcon = secondaryAction?.icon ?? LayoutGrid;

  return (
    <div className="flex min-h-full flex-1 items-center justify-center bg-gradient-to-br from-primary/5 via-background to-muted/20 p-4">
      <Card className="w-full max-w-md border-border/60 shadow-sm">
        <CardHeader className="space-y-4 text-center">
          <div
            className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${toneIconClass[tone]}`}
          >
            <Icon className="h-8 w-8" aria-hidden />
          </div>
          <div className="space-y-2">
            <CardTitle className="text-xl tracking-tight">{title}</CardTitle>
            <CardDescription className="text-base leading-relaxed">
              {description}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {hint ? (
            <div className="rounded-lg bg-muted/50 p-3 text-left text-sm text-muted-foreground leading-relaxed">
              {hint}
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <Button asChild className="w-full" variant={primaryAction.variant ?? "default"}>
              <Link href={primaryAction.href}>
                <PrimaryIcon className="mr-2 h-4 w-4" aria-hidden />
                {primaryAction.label}
              </Link>
            </Button>

            {secondaryAction ? (
              <Button
                asChild
                className="w-full"
                variant={secondaryAction.variant ?? "outline"}
              >
                <Link href={secondaryAction.href}>
                  <SecondaryIcon className="mr-2 h-4 w-4" aria-hidden />
                  {secondaryAction.label}
                </Link>
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
