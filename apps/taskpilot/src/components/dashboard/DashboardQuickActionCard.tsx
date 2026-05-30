import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface DashboardQuickActionCardProps {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
  className?: string;
  "data-tour"?: string;
}

export default function DashboardQuickActionCard({
  href,
  title,
  description,
  icon: Icon,
  className,
  "data-tour": dataTour,
}: DashboardQuickActionCardProps) {
  return (
    <Link
      href={href}
      data-tour={dataTour}
      className={cn(
        "group flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm transition-colors",
        "hover:border-primary/35 hover:bg-primary/[0.03]",
        className
      )}
    >
      <span className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Icon className="h-5 w-5 text-primary" aria-hidden />
        </span>
        <span className="font-medium group-hover:text-primary">{title}</span>
      </span>
      <span className="text-sm leading-relaxed text-muted-foreground">
        {description}
      </span>
      <span className="mt-auto flex items-center gap-1 text-sm font-medium text-primary">
        Open
        <ArrowRight
          className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      </span>
    </Link>
  );
}
