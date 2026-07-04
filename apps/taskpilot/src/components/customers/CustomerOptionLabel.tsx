import { Building2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { CustomerLite } from "@/lib/customer-lite";

interface CustomerOptionLabelProps {
  customer: Pick<CustomerLite, "customerName" | "companyName" | "gstin">;
  compact?: boolean;
  className?: string;
}

export function CustomerOptionLabel({
  customer,
  compact = false,
  className,
}: CustomerOptionLabelProps) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", className)}>
      <span className={cn("truncate font-medium", compact ? "text-sm" : "text-sm")}>
        {customer.customerName}
      </span>
      {customer.companyName ? (
        <span className="flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground">
          <Building2 className="h-3 w-3 shrink-0" aria-hidden />
          <span className="truncate">{customer.companyName}</span>
        </span>
      ) : null}
      {customer.gstin ? (
        <Badge variant="outline" className="w-fit font-mono text-[10px]">
          {customer.gstin}
        </Badge>
      ) : (
        <span className="text-xs text-muted-foreground">—</span>
      )}
    </div>
  );
}
