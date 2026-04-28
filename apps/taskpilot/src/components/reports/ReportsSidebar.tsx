"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/reports/tasks", label: "Tasks" },
  { href: "/reports/worklog", label: "Worklog" },
  { href: "/reports/productivity", label: "Productivity" },
  { href: "/reports/audit", label: "Audit" },
  { href: "/reports/customers", label: "Customers" },
  { href: "/reports/members", label: "Members" },
];

export default function ReportsSidebar() {
  const pathname = usePathname();
  return (
    <aside className="w-full border-b p-4 md:w-56 md:border-b-0 md:border-r">
      <nav className="flex flex-wrap gap-2 md:flex-col">
        {ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "rounded-md px-3 py-2 text-sm hover:bg-muted",
              pathname === item.href ? "bg-muted font-medium" : "text-muted-foreground"
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
