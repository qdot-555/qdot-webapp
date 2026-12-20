import type { ReactNode } from "react";
import { Building2, ChevronRight, KeyRound, Mail } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  /** Opens the quick credentials modal for a customer. */
  onOpenCredentials?: (customerId: string) => void;
  /** For a collaborator: its immediate upstream organization, shown as its customer (read only). */
  upstreamOrganization?: UpstreamCustomerCard | null;
  className?: string;
}

/** The delegating organization's details as shown on its customer card. */
export type UpstreamCustomerCard = {
  name: string;
  companyName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  gstin?: string | null;
  /** Only the name is shown (members and viewers do not see the organization's details). */
  detailsHidden?: boolean;
};

function CustomerSummaryCard({
  name,
  companyName,
  email,
  gstin,
  phoneNumber,
  note,
  onOpen,
  onOpenCredentials,
  testId,
  detailsHidden = false,
}: {
  name: string;
  companyName: string | null;
  email: string | null;
  gstin: string | null;
  phoneNumber: string | null;
  /** A short line under the name (the delegating organization's role). */
  note?: string;
  onOpen?: () => void;
  onOpenCredentials?: () => void;
  testId?: string;
  detailsHidden?: boolean;
}) {
  const interactive = Boolean(onOpen);
  const phone = phoneNumber?.trim() || null;
  return (
    <div
      className={cn(
        "relative rounded-lg bg-muted/40 px-3 py-2.5 transition-colors",
        interactive && "hover:bg-muted/60 hover:ring-1 hover:ring-border"
      )}
      data-testid={testId}
    >
      {interactive ? (
        <button
          type="button"
          className="absolute inset-0 z-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`View ${name} details`}
          onClick={onOpen}
        />
      ) : null}
      <div className="relative z-10 flex items-start gap-3 pointer-events-none">
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-base font-medium leading-snug text-foreground">{name}</p>
            {companyName ? (
              <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
                <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{companyName}</span>
              </p>
            ) : null}
            {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
          </div>
          {detailsHidden ? null : (
          <dl className="grid gap-2 sm:grid-cols-2">
            <div className="min-w-0 space-y-0.5">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Email</dt>
              <dd className="min-w-0 text-sm">
                {email ? (
                  <a
                    href={`mailto:${email}`}
                    className="pointer-events-auto inline-flex max-w-full items-center gap-1.5 text-foreground/90 underline-offset-2 hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate" title={email}>{email}</span>
                  </a>
                ) : (
                  <span className="text-muted-foreground">No email</span>
                )}
              </dd>
            </div>
            <div className="min-w-0 space-y-0.5">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">GSTIN</dt>
              <dd>
                {gstin ? (
                  <Badge variant="outline" className="font-mono text-xs">
                    {gstin}
                  </Badge>
                ) : (
                  <span className="text-sm text-muted-foreground">No GSTIN</span>
                )}
              </dd>
            </div>
          </dl>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onOpenCredentials && !detailsHidden ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="pointer-events-auto h-7 w-7 text-muted-foreground hover:bg-primary/10 hover:text-primary"
              title="View credentials"
              aria-label={`Open ${name} credentials`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenCredentials();
              }}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden />
            </Button>
          ) : null}
          {phone && !detailsHidden ? <CustomerPhoneQr phoneNumber={phone} customerName={name} size={48} className="pointer-events-auto" /> : null}
          {interactive ? <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
        </div>
      </div>
    </div>
  );
}

export function TaskCustomersSection({
  customers,
  picker,
  onViewCustomer,
  onOpenCredentials,
  upstreamOrganization = null,
  className,
}: TaskCustomersSectionProps) {
  return (
    <section className={cn("space-y-3", className)}>
      <TaskSheetSectionLabel>Customers</TaskSheetSectionLabel>

      {picker ? <div className="space-y-2">{picker}</div> : null}

      {upstreamOrganization ? (
        // Display only: the delegating organization's business details, not a stored customer.
        <CustomerSummaryCard
          testId="upstream-customer"
          name={upstreamOrganization.name}
          companyName={upstreamOrganization.companyName ?? null}
          email={upstreamOrganization.email ?? null}
          gstin={upstreamOrganization.gstin ?? null}
          phoneNumber={upstreamOrganization.phoneNumber ?? null}
          note="Shared this task with you"
          detailsHidden={upstreamOrganization.detailsHidden}
        />
      ) : null}

      {customers.length > 0 ? (
        <ul className="max-h-[min(40vh,20rem)] space-y-2 overflow-y-auto overscroll-contain pr-1">
          {customers.map((customer) => (
            <li key={customer.id}>
              <CustomerSummaryCard
                name={customer.customerName}
                companyName={customer.companyName}
                email={customer.email}
                gstin={customer.gstin}
                phoneNumber={customer.phoneNumber}
                onOpen={onViewCustomer ? () => onViewCustomer(customer.id) : undefined}
                onOpenCredentials={
                  onOpenCredentials ? () => onOpenCredentials(customer.id) : undefined
                }
              />
            </li>
          ))}
        </ul>
      ) : upstreamOrganization ? null : (
        <div className="rounded-lg bg-muted/40 px-4 py-3.5">
          <p className="text-sm text-muted-foreground">No customers linked</p>
        </div>
      )}
    </section>
  );
}
