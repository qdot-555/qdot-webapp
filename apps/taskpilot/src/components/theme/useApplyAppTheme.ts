"use client";

import { useCallback } from "react";
import { useTheme } from "next-themes";
import { useUpdateUserPreferences } from "@/lib/hooks/useUserPreferences";
import type { AppTheme } from "@/lib/theme";

export function useApplyAppTheme() {
  const { setTheme } = useTheme();
  const updatePreferences = useUpdateUserPreferences();

  return useCallback(
    (next: AppTheme) => {
      setTheme(next);
      updatePreferences.mutate({ patch: { theme: next }, silent: true });
    },
    [setTheme, updatePreferences]
  );
}
