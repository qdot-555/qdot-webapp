"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface BackButtonProps {
  /** Where to land when there is no in-app history to pop. */
  fallbackHref: string;
  className?: string;
}

/**
 * Go back one step, staying inside the app.
 *
 * A plain link would always go to the same place and a bare `router.back()`
 * does nothing useful when the page was opened directly, so this pops history
 * when there is any and otherwise navigates up to `fallbackHref`.
 */
export default function BackButton({
  fallbackHref,
  className,
}: BackButtonProps) {
  const router = useRouter();

  function goBack() {
    // Decided on click rather than during render: history depth is only known
    // on the client, and branching on it in the markup would not match the
    // server-rendered HTML.
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={goBack}
      aria-label="Go back"
      className={cn(
        "h-9 shrink-0 gap-1.5 px-2 text-muted-foreground",
        "hover:bg-primary/[0.06] hover:text-foreground",
        className
      )}
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      <span className="hidden text-sm sm:inline">Back</span>
    </Button>
  );
}
