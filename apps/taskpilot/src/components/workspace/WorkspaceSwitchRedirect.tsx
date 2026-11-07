"use client";

import { useEffect } from "react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

export function WorkspaceSwitchRedirect({ switchUrl }: { switchUrl: string }) {
  useEffect(() => {
    // Perform instant browser navigation to the workspace switch handler
    window.location.replace(switchUrl);
  }, [switchUrl]);

  return (
    <div className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-3">
      <LoadingSpinner size="lg" className="text-primary" />
      <p className="text-sm text-muted-foreground animate-pulse">
        Switching workspace…
      </p>
      <script
        dangerouslySetInnerHTML={{
          __html: `window.location.replace(${JSON.stringify(switchUrl)});`,
        }}
      />
    </div>
  );
}
