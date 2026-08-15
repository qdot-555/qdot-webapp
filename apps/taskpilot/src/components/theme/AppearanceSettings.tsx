"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useApplyAppTheme } from "@/components/theme/useApplyAppTheme";
import { type AppTheme, isAppTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPTIONS: { value: AppTheme; label: string; hint: string; icon: typeof Sun }[] = [
  { value: "system", label: "System", hint: "Match your device", icon: Monitor },
  { value: "light", label: "Light", hint: "Always light", icon: Sun },
  { value: "dark", label: "Dark", hint: "Always dark", icon: Moon },
];

export function AppearanceSettings({ className }: { className?: string }) {
  const { theme } = useTheme();
  const applyTheme = useApplyAppTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const value: AppTheme = mounted && isAppTheme(theme) ? theme : "system";

  return (
    <section
      id="appearance"
      className={cn("rounded-xl border border-border/80 bg-card p-4 shadow-sm", className)}
    >
      <h3 className="text-sm font-semibold">Appearance</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Follow your device, or lock light or dark. The header icon switches light and dark; choose
        System here to follow the OS again.
      </p>
      <RadioGroup
        className="mt-4 grid gap-2 sm:grid-cols-3"
        value={value}
        onValueChange={(next) => {
          if (isAppTheme(next)) applyTheme(next);
        }}
        disabled={!mounted}
        aria-label="Color theme"
      >
        {OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <Label
              key={option.value}
              htmlFor={`theme-${option.value}`}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-lg border border-border/80 px-3 py-2.5",
                "hover:bg-accent/50 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
              )}
            >
              <RadioGroupItem id={`theme-${option.value}`} value={option.value} />
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="block text-xs text-muted-foreground">{option.hint}</span>
              </span>
            </Label>
          );
        })}
      </RadioGroup>
    </section>
  );
}
