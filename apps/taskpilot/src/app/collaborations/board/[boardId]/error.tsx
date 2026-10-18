"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown when the delegated board cannot be loaded; reveals nothing about the board. */
export default function DelegatedBoardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center">
      <AlertTriangle className="h-8 w-8 text-muted-foreground" />
      <h1 className="text-lg font-semibold text-foreground">Couldn&apos;t load delegated tasks</h1>
      <p className="text-sm text-muted-foreground">Something went wrong while loading this board. Try again in a moment.</p>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => reset()}>Try again</Button>
        <Button asChild size="sm" variant="outline">
          <Link href="/collaborations">Collaboration</Link>
        </Button>
      </div>
    </div>
  );
}
