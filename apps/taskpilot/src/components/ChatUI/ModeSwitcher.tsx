"use client";

import { cn } from "@/lib/utils";
import { CHAT_VIEW_LABEL, type ChatViewMode } from "@/components/ChatUI/types";

const MODES: ChatViewMode[] = ["compact", "expanded", "fullscreen"];

interface ModeSwitcherProps {
  mode: ChatViewMode;
  onChange: (mode: ChatViewMode) => void;
  /** Show text labels beside icons when the shell is wide enough. */
  labeled?: boolean;
}

/**
 * Segmented control for compact, expanded, and full-screen chat shells.
 * Icons match the Stitch mode switcher.
 */
export default function ModeSwitcher({
  mode,
  onChange,
  labeled = false,
}: ModeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Chat view"
      className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-muted/70 p-0.5 text-muted-foreground"
    >
      {MODES.map((id) => {
        const active = id === mode;
        const label = CHAT_VIEW_LABEL[id];
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            aria-label={`${label} view`}
            title={active ? `${label} view` : `Switch to ${label} view`}
            onClick={() => onChange(id)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md p-1 text-xs font-medium transition-all duration-150",
              labeled && "px-2 py-1",
              active
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
            )}
          >
            <ModeIcon mode={id} />
            {labeled ? (
              <span className="hidden sm:inline">
                {id === "fullscreen" ? "Full" : label}
              </span>
            ) : (
              <span className="sr-only">{label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function ModeIcon({ mode }: { mode: ChatViewMode }) {
  const common = {
    className: "h-3.5 w-3.5",
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 2,
    viewBox: "0 0 24 24",
    "aria-hidden": true as const,
  };

  if (mode === "compact") {
    return (
      <svg {...common}>
        <rect height="18" rx="2" width="18" x="3" y="3" />
        <line x1="14" x2="14" y1="3" y2="21" />
      </svg>
    );
  }

  if (mode === "expanded") {
    return (
      <svg {...common}>
        <rect height="18" rx="2" width="18" x="3" y="3" />
        <line x1="9" x2="9" y1="3" y2="21" />
        <line x1="16" x2="16" y1="3" y2="21" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}
