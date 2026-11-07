"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/lib/use-hydrated";
import {
  FAB_SIZE,
  clampFabPosition,
  defaultFabPosition,
  hasSeenAssistantPulse,
  markAssistantPulseSeen,
  readFabPosition,
  writeFabPosition,
  type FabPosition,
} from "@/lib/assistant/fab-position";

const DRAG_THRESHOLD = 6;

interface AssistantFabProps {
  open: boolean;
  onOpen: () => void;
  panelId: string;
  hidden?: boolean;
  pulse?: boolean;
}

export default function AssistantFab({
  open,
  onOpen,
  panelId,
  hidden,
  pulse,
}: AssistantFabProps) {
  const mounted = useHydrated();
  const [pos, setPos] = useState<FabPosition>({ x: 0, y: 0 });
  const [shouldPulse, setShouldPulse] = useState(false);
  const [placedFor, setPlacedFor] = useState<boolean | undefined | null>(null);
  const dragging = useRef(false);
  const moved = useRef(false);
  const origin = useRef({ x: 0, y: 0, px: 0, py: 0 });

  // Place the FAB once on the client, and again whenever `pulse` changes.
  if (mounted && placedFor !== pulse) {
    setPlacedFor(pulse);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const saved = readFabPosition();
    setPos(
      saved
        ? clampFabPosition(saved.x, saved.y, FAB_SIZE, w, h)
        : defaultFabPosition(w, h)
    );
    if (pulse && !hasSeenAssistantPulse()) {
      setShouldPulse(true);
    }
  }

  useEffect(() => {
    if (shouldPulse) markAssistantPulseSeen();
  }, [shouldPulse]);

  useEffect(() => {
    function onResize() {
      setPos((p) =>
        clampFabPosition(p.x, p.y, FAB_SIZE, window.innerWidth, window.innerHeight)
      );
    }
    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      dragging.current = true;
      moved.current = false;
      origin.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    [pos]
  );

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragging.current) return;
    const dx = e.clientX - origin.current.x;
    const dy = e.clientY - origin.current.y;
    if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) {
      moved.current = true;
    }
    if (!moved.current) return;
    setPos(
      clampFabPosition(
        origin.current.px + dx,
        origin.current.py + dy,
        FAB_SIZE,
        window.innerWidth,
        window.innerHeight
      )
    );
  }, []);

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!dragging.current) return;
      dragging.current = false;
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (moved.current) {
        setPos((p) => {
          const next = clampFabPosition(
            p.x,
            p.y,
            FAB_SIZE,
            window.innerWidth,
            window.innerHeight
          );
          writeFabPosition(next);
          return next;
        });
        return;
      }
      onOpen();
    },
    [onOpen]
  );

  if (!mounted || hidden) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-tour="dashboard-assistant"
          aria-label="Ask TaskPilot"
          aria-expanded={open}
          aria-controls={panelId}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className={cn(
            "fixed z-[60] flex h-14 w-14 cursor-grab items-center justify-center rounded-full",
            "bg-primary text-primary-foreground shadow-[var(--elevation-3)]",
            "ring-1 ring-primary/20 transition-transform hover:-translate-y-0.5 active:scale-95 active:cursor-grabbing",
            "touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            shouldPulse &&
              "motion-safe:animate-[assistant-pulse_1.6s_ease-in-out_2] motion-reduce:animate-none"
          )}
          style={{ left: pos.x, top: pos.y }}
        >
          <Sparkles className="h-6 w-6" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent side="left">Ask TaskPilot</TooltipContent>
    </Tooltip>
  );
}
