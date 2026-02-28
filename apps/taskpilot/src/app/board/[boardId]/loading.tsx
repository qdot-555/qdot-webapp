import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <main className="p-4 sm:p-6 space-y-4">
      <Skeleton className="h-6 w-40" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="min-w-72 rounded-md border p-3 space-y-2">
            <Skeleton className="h-5 w-32" />
            {Array.from({ length: 3 }).map((__, j) => (
              <Skeleton key={j} className="h-8 w-full" />
            ))}
          </div>
        ))}
      </div>
    </main>
  );
}

