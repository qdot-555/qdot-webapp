import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col bg-background">
      <div className="border-b bg-background p-3 pb-2.5 sm:px-5 sm:pt-4 sm:pb-2.5">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="mt-3 h-9 w-full max-w-md" />
      </div>
      <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto p-4 sm:gap-5 sm:p-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex h-full min-h-[320px] w-72 min-w-72 shrink-0 flex-col rounded-lg border border-border bg-muted/50 p-2.5 lg:w-80 lg:min-w-80"
          >
            <Skeleton className="h-5 w-28" />
            <div className="mt-3 flex flex-1 flex-col gap-2">
              {Array.from({ length: 3 }).map((__, j) => (
                <Skeleton key={j} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
