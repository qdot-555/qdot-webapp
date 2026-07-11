import { Skeleton } from "@/components/ui/skeleton";

/** Shaped report skeleton: KPI row + chart + table (limits CLS). */
export default function ReportsSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-busy="true" aria-label="Loading report">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  );
}
