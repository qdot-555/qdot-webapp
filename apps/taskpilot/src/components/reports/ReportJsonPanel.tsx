"use client";

import ReportsSkeleton from "@/components/reports/ReportsSkeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function ReportJsonPanel({
  title,
  isLoading,
  error,
  data,
}: {
  title: string;
  isLoading: boolean;
  error: string | null;
  data: unknown;
}) {
  if (isLoading) return <ReportsSkeleton />;
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Could not load {title}</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  return <pre className="max-h-[70vh] overflow-auto rounded-md border bg-muted p-3 text-xs">{JSON.stringify(data, null, 2)}</pre>;
}
