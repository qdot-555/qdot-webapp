"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { HeaderIconButton } from "@/components/layout/HeaderToolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useApplyAppTheme } from "@/components/theme/useApplyAppTheme";

export function ThemeToggle() {
  const { resolvedTheme } = useTheme();
  const applyTheme = useApplyAppTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = resolvedTheme === "dark";
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";

  if (!mounted) {
    return (
      <HeaderIconButton aria-label="Toggle color theme" disabled>
        <Sun className="h-4 w-4 opacity-0" aria-hidden />
      </HeaderIconButton>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <HeaderIconButton
          aria-label={label}
          onClick={() => applyTheme(isDark ? "light" : "dark")}
        >
          {isDark ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
        </HeaderIconButton>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
