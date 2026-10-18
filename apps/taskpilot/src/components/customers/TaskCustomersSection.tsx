import type { ReactNode } from "react";
import { Building2, ChevronRight, Mail } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TaskSheetSectionLabel } from "@/components/board/task-sheet-ui";
import { CustomerPhoneQr } from "@/components/customers/CustomerPhoneQr";
import { cn } from "@/lib/utils";
import type { CustomerLite } from "@/lib/customer-lite";

interface TaskCustomersSectionProps {
  customers: CustomerLite[];
  /** Multi-select control shown under the section label when editable. */
  picker?: ReactNode;
  /** Opens full customer details when a summary card is activated. */
  onViewCustomer?: (customerId: string) => void;
  /** For a collaborator: its immediate upstream organization, shown as its customer (read only). */
  upstreamOrganization?: { name: string } | null;
  className?: string;
}

export function TaskCustomersSection({
  customers,
  picker,
  onViewCustomer,
  upstreamOrganization = null,
  className,
}: TaskCustomersSectionProps) {
  return (
    <section className={cn("space-y-3", className)}>
      <TaskSheetSectionLabel>Customers</TaskSheetSectionLabel>

      {picker ? <div className="space-y-2">{picker}</div> : null}

      {upstreamOrganization ? (
        <div className="flex items-start gap-3 rounded-lg bg-muted/40 px-3 py-2.5" data-testid="upstream-customer">
          <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0">
            <p className="text-base font-medium leading-snug text-foreground">{upstreamOrganization.name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Delegating organization</p>
          </div>
        </div>
      ) : null}

      {customers.length > 0 ? (
        <ul className="max-h-[min(40vh,20rem)] space-y-2 overflow-y-auto overscroll-contain pr-1">
          {customers.map((customer) => {
            const interactive = Boolean(onViewCustomer);
            const phone = customer.phoneNumber?.trim() || null;
            return (
              <li
                key={customer.id}
                className={cn(
                  "relative rounded-lg bg-muted/40 px-3 py-2.5 transition-colors",
                  interactive && "hover:bg-muted/60 hover:ring-1 hover:ring-border"
                )}
              >
                {interactive ? (
                  <button
                    type="button"
                    className="absolute inset-0 z-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`View ${customer.customerName} details`}
                    onClick={() => onViewCustomer?.(customer.id)}
                  />
                ) : null}
                <div className="relative z-10 flex items-start gap-3 pointer-events-none">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <p className="text-base font-medium leading-snug text-foreground">
                        {customer.customerName}
                      </p>
                      {customer.companyName ? (
                        <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
                          <Building2
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden
                          />
                          <span>{customer.companyName}</span>
                        </p>
                      ) : null}
                    </div>
                    <dl className="grid gap-2 sm:grid-cols-2">
                      <div className="min-w-0 space-y-0.5">
                        <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Email
                        </dt>
                        <dd className="min-w-0 text-sm">
                          {customer.email ? (
                            <a
                              href={`mailto:${customer.email}`}
                              className="pointer-events-auto inline-flex max-w-full items-center gap-1.5 text-foreground/90 underline-offset-2 hover:underline"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Mail
                                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                aria-hidden
                              />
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
                  {phone ? (
                    <CustomerPhoneQr
                      phoneNumber={phone}
                      customerName={customer.customerName}
                      size={48}
                      className="pointer-events-auto"
                    />
                  ) : null}
                  {interactive ? (
                    <ChevronRight
                      className="mt-1 h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : upstreamOrganization ? null : (
        <div className="rounded-lg bg-muted/40 px-4 py-3.5">
          <p className="text-sm text-muted-foreground">No customers linked</p>
        </div>
      )}
    </section>
  );
}
