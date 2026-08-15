"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { ApiError } from "@/lib/api-client";
import { isAppTheme } from "@/lib/theme";
import { useUserPreferences } from "@/lib/hooks/useUserPreferences";

/** Apply a saved account theme once after login. localStorage/OS stay until then. */
export function ThemeSync() {
  const { setTheme } = useTheme();
  const applied = useRef(false);
  const { data, isSuccess, isError } = useUserPreferences({
    retry: (failureCount, err) => {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        return false;
      }
      return failureCount < 2;
    },
  });

  useEffect(() => {
    if (applied.current) return;
    if (isError) {
      applied.current = true;
      return;
    }
    if (!isSuccess) return;
    applied.current = true;
    if (isAppTheme(data?.theme)) {
      setTheme(data.theme);
    }
  }, [data?.theme, isError, isSuccess, setTheme]);

  return null;
}
