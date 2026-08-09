import { Skeleton } from "@/components/ui/skeleton";
import { AuthLayoutFallback } from "@/components/auth/AuthLayout";

/** Generic list/settings content skeleton (layout chrome already painted). */
export function ListPageSkeleton() {
  return (
    <div className="space-y-4 p-4 sm:p-6" role="status" aria-busy="true" aria-label="Loading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-8 w-40 motion-reduce:animate-none" />
        <Skeleton className="h-9 w-28 motion-reduce:animate-none" />
      </div>
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-xl motion-reduce:animate-none" />
      ))}
    </div>
  );
}

export function SettingsPageSkeleton() {
  return <ListPageSkeleton />;
}

/** Reports: KPI row + chart + table heights to limit CLS. */
export function ReportsPageSkeleton() {
  return (
    <div className="space-y-4 p-4 sm:p-6" role="status" aria-busy="true" aria-label="Loading report">
      <div className="space-y-2">
        <Skeleton className="h-7 w-36 motion-reduce:animate-none" />
        <Skeleton className="h-4 w-64 max-w-full motion-reduce:animate-none" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl motion-reduce:animate-none" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-xl motion-reduce:animate-none" />
      <Skeleton className="h-48 w-full rounded-xl motion-reduce:animate-none" />
    </div>
  );
}

export function PortalPageSkeleton() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6" role="status" aria-busy="true" aria-label="Loading portal">
      <Skeleton className="h-8 w-48 motion-reduce:animate-none" />
      <Skeleton className="h-4 w-72 max-w-full motion-reduce:animate-none" />
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-xl motion-reduce:animate-none" />
      ))}
    </div>
  );
}

export function PortalBoardSkeleton() {
  return (
    <div
      className="flex h-[calc(100vh-3.5rem)] flex-col bg-muted/30"
      role="status"
      aria-busy="true"
      aria-label="Loading board"
    >
      <div className="border-b bg-background p-4 sm:p-6 pb-3">
        <Skeleton className="h-7 w-48 motion-reduce:animate-none" />
      </div>
      <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto p-4 sm:gap-5 sm:p-6">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="flex h-full min-h-[280px] w-72 min-w-72 shrink-0 flex-col rounded-xl border-2 border-muted p-3"
          >
            <Skeleton className="h-5 w-28 motion-reduce:animate-none" />
            <div className="mt-3 flex flex-1 flex-col gap-2">
              {Array.from({ length: 2 }).map((__, j) => (
                <Skeleton key={j} className="h-20 w-full rounded-lg motion-reduce:animate-none" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BoardListSkeleton() {
  return (
    <div className="space-y-4 p-4 sm:p-6" role="status" aria-busy="true" aria-label="Loading boards">
      <Skeleton className="h-8 w-40 motion-reduce:animate-none" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

export function AuthPageSkeleton() {
  return <AuthLayoutFallback />;
}

export function OrgSwitchSkeleton() {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center gap-4 p-6"
      role="status"
      aria-busy="true"
      aria-label="Switching organization"
    >
      <Skeleton className="h-10 w-10 rounded-full motion-reduce:animate-none" />
      <Skeleton className="h-4 w-48 motion-reduce:animate-none" />
    </div>
  );
}

export function RootPageSkeleton() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6" role="status" aria-busy="true">
      <Skeleton className="h-8 w-40 motion-reduce:animate-none" />
    </div>
  );
}

export function InvitePageSkeleton() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6" role="status" aria-busy="true">
      <div className="w-full max-w-md space-y-4 rounded-xl border p-6">
        <Skeleton className="h-7 w-48 motion-reduce:animate-none" />
        <Skeleton className="h-4 w-full motion-reduce:animate-none" />
        <Skeleton className="h-4 w-3/4 motion-reduce:animate-none" />
        <Skeleton className="h-10 w-full motion-reduce:animate-none" />
      </div>
    </div>
  );
}
