"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { MessageCircle } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  FAB_SIZE,
  clampFabPosition,
  defaultFabPosition,
  readFabPosition,
  writeFabPosition,
  type FabPosition,
} from "@/lib/chat/fab-position";

const DRAG_THRESHOLD = 6;

const subscribeNoop = () => () => {};

interface ChatFabProps {
  open: boolean;
  onOpen: () => void;
  panelId: string;
  hidden?: boolean;
  unread?: number;
}

export default function ChatFab({
  open,
  onOpen,
  panelId,
  hidden,
  unread = 0,
}: ChatFabProps) {
  /** False during SSR/hydration; window/sessionStorage are read after that. */
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [pos, setPos] = useState<FabPosition>({ x: 0, y: 0 });
  const [posRestored, setPosRestored] = useState(false);
  const dragging = useRef(false);
  const moved = useRef(false);
  const origin = useRef({ x: 0, y: 0, px: 0, py: 0 });

  if (mounted && !posRestored) {
    setPosRestored(true);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const saved = readFabPosition();
    setPos(
      saved
        ? clampFabPosition(saved.x, saved.y, FAB_SIZE, w, h)
        : defaultFabPosition(w, h)
    );
  }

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
      e.currentTarget.setPointerCapture(e.pointerId);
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
        e.currentTarget.releasePointerCapture(e.pointerId);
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
      }
    },
    []
  );

  if (!mounted || hidden) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-tour="org-chat-fab"
          aria-label={unread > 0 ? `Messages, ${unread} unread` : "Messages"}
          aria-expanded={open}
          aria-controls={panelId}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClick={() => {
            if (!moved.current) onOpen();
          }}
          className={cn(
            "fixed z-[100] flex h-14 w-14 cursor-grab items-center justify-center rounded-full",
            "bg-primary text-primary-foreground shadow-[var(--elevation-3)]",
            "ring-1 ring-primary/20 transition-transform hover:-translate-y-0.5 active:scale-95 active:cursor-grabbing",
            "touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          )}
          style={{ left: pos.x, top: pos.y }}
        >
          <MessageCircle className="h-6 w-6" aria-hidden />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="left">Messages</TooltipContent>
    </Tooltip>
  );
}
