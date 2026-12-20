"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileMinus, FilePlus, FileSpreadsheet, FileText, IndianRupee, LayoutDashboard, ScrollText, Settings, ShoppingCart, Truck } from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/billing", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/billing/invoices", label: "Invoices", icon: FileText },
  { href: "/billing/quotations", label: "Quotations", icon: ScrollText },
  { href: "/billing/credit-notes", label: "Credit notes", icon: FileMinus },
  { href: "/billing/debit-notes", label: "Debit notes", icon: FilePlus },
  { href: "/billing/delivery-challans", label: "Delivery challans", icon: Truck },
  { href: "/billing/payments", label: "Payments", icon: IndianRupee },
  { href: "/billing/purchases", label: "Purchases", icon: ShoppingCart },
  { href: "/billing/gst-returns", label: "GST returns", icon: FileSpreadsheet },
  { href: "/billing/settings", label: "Settings", icon: Settings },
];

export function BillingNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Billing"
      className="billing-no-print -mx-1 flex flex-wrap gap-x-1 gap-y-0 border-b px-1 pb-px"
    >
      {LINKS.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm font-medium transition-colors",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
