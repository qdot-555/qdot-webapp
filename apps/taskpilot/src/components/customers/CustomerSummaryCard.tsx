import type { ReactNode } from "react";
import { Building2, Mail } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TaskSheetSectionLabel } from "@/components/board/task-sheet-ui";
import { cn } from "@/lib/utils";
import type { CustomerLite } from "@/lib/customer-lite";

interface CustomerSummaryCardProps {
  customer: CustomerLite | null;
  actions?: ReactNode;
  className?: string;
}

export function CustomerSummaryCard({
  customer,
  actions,
  className,
}: CustomerSummaryCardProps) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TaskSheetSectionLabel>Customer</TaskSheetSectionLabel>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>

      {customer ? (
        <div className="rounded-lg bg-muted/40 px-4 py-3.5">
          <div className="space-y-3">
            <div>
              <p className="text-base font-medium leading-snug text-foreground">
                {customer.customerName}
              </p>
              {customer.companyName ? (
                <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
                  <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span>{customer.companyName}</span>
                </p>
              ) : null}
            </div>

            <dl className="grid gap-2.5 sm:grid-cols-2">
              <div className="min-w-0 space-y-0.5">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Email
                </dt>
                <dd className="min-w-0 text-sm">
                  {customer.email ? (
                    <a
                      href={`mailto:${customer.email}`}
                      className="inline-flex max-w-full items-center gap-1.5 text-foreground/90 underline-offset-2 hover:underline"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="break-all">{customer.email}</span>
                    </a>
                  ) : (
                    <span className="text-muted-foreground">No email</span>
                  )}
                </dd>
              </div>
              <div className="min-w-0 space-y-0.5">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  GSTIN
                </dt>
                <dd>
                  {customer.gstin ? (
                    <Badge variant="outline" className="font-mono text-xs">
                      {customer.gstin}
                    </Badge>
                  ) : (
                    <span className="text-sm text-muted-foreground">No GSTIN</span>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      ) : (
        <div className="rounded-lg bg-muted/40 px-4 py-3.5">
          <p className="text-sm text-muted-foreground">No customer linked</p>
        </div>
      )}
    </section>
  );
}
