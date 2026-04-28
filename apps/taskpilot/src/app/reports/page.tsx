import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const LINKS = [
  { href: "/reports/tasks", title: "Tasks" },
  { href: "/reports/worklog", title: "Worklog" },
  { href: "/reports/productivity", title: "Productivity" },
  { href: "/reports/audit", title: "Audit" },
  { href: "/reports/customers", title: "Customers" },
  { href: "/reports/members", title: "Members" },
];

export default function ReportsPage() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {LINKS.map((item) => (
        <Link key={item.href} href={item.href}>
          <Card className="hover:bg-muted/40">
            <CardHeader><CardTitle>{item.title}</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground">Open {item.title} report</CardContent>
          </Card>
        </Link>
      ))}
    </div>
  );
}
