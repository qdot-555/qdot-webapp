import { FileBarChart } from "lucide-react";

export default function ReportsHeader({ orgName }: { orgName: string | null }) {
  return (
    <div className="border-b bg-background px-6 py-4">
      <div className="flex items-center gap-2">
        <FileBarChart className="h-5 w-5 text-primary" />
        <h1 className="text-xl font-semibold">Reports</h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {orgName
          ? `Organization-wide analytics for ${orgName}.`
          : "Team workload and analytics for your active workspace."}
      </p>
    </div>
  );
}
