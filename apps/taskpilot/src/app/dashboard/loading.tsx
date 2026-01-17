import { LayoutGrid } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Dashboard loading state - shown while the dashboard layout and page are loading.
 * This provides immediate visual feedback after authentication redirect.
 */
export default function DashboardLoading() {
  return (
    <div className="flex min-h-screen flex-col">
      {/* Header Skeleton */}
      <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur">
        <div className="flex h-14 items-center justify-between px-4 lg:px-6">
          {/* Left side - Logo */}
          <div className="flex items-center gap-2">
            <LayoutGrid className="h-5 w-5 text-primary" />
            <span className="font-semibold hidden sm:inline">
              {process.env.NEXT_PUBLIC_APP_NAME || "TaskPilot"}
            </span>
          </div>
          
          {/* Center - Workspace Switcher Skeleton */}
          <Skeleton className="h-9 w-48" />
          
          {/* Right side - Actions Skeleton */}
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-9 rounded-full" />
            <Skeleton className="h-9 w-9 rounded-full" />
            <Skeleton className="h-9 w-9 rounded-full" />
          </div>
        </div>
      </header>

      {/* Main Content Skeleton */}
      <main className="flex-1 p-6">
        <div className="space-y-6 max-w-4xl">
          {/* Page Title */}
          <div className="flex items-center justify-between">
            <Skeleton className="h-7 w-32" />
          </div>
          
          {/* Content Cards */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rounded-lg border p-4 space-y-3">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            ))}
          </div>
          
          {/* Additional Loading Elements */}
          <div className="space-y-3">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-10 w-64" />
          </div>
        </div>
      </main>
    </div>
  );
}

