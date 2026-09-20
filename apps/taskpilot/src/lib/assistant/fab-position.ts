const FAB_KEY = "taskpilot:assistantFab:v1";
const TIP_KEY = "taskpilot:assistantTipSeen:v1";
const PULSE_KEY = "taskpilot:assistantPulseSeen:v1";
const OPENED_KEY = "taskpilot:assistantOpened:v1";

export interface FabPosition {
  x: number;
  y: number;
}

export const FAB_SIZE = 56;
const MARGIN = 20;

/** Clamp FAB top-left so the full button stays on-screen. */
export function clampFabPosition(
  x: number,
  y: number,
  size: number,
  viewportW: number,
  viewportH: number,
  margin = MARGIN
): FabPosition {
  const maxX = Math.max(margin, viewportW - size - margin);
  const maxY = Math.max(margin, viewportH - size - margin);
  return {
    x: Math.min(maxX, Math.max(margin, x)),
    y: Math.min(maxY, Math.max(margin, y)),
  };
}

export function defaultFabPosition(
  viewportW: number,
  viewportH: number,
  size = FAB_SIZE
): FabPosition {
  return clampFabPosition(
    viewportW - size - MARGIN,
    viewportH - size - MARGIN,
    size,
    viewportW,
    viewportH
  );
}

export function readFabPosition(): FabPosition | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(FAB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FabPosition;
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeFabPosition(pos: FabPosition): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(FAB_KEY, JSON.stringify(pos));
  } catch {
    // ignore quota
  }
}

export function hasSeenAssistantTip(): boolean {
  if (typeof sessionStorage === "undefined") return true;
  return sessionStorage.getItem(TIP_KEY) === "1";
}

export function markAssistantTipSeen(): void {
  try {
    sessionStorage.setItem(TIP_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function hasSeenAssistantPulse(): boolean {
  if (typeof sessionStorage === "undefined") return true;
  return sessionStorage.getItem(PULSE_KEY) === "1";
}

export function markAssistantPulseSeen(): void {
  try {
    sessionStorage.setItem(PULSE_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function hasOpenedAssistant(): boolean {
  if (typeof sessionStorage === "undefined") return true;
  return sessionStorage.getItem(OPENED_KEY) === "1";
}

export function markAssistantOpened(): void {
  try {
    sessionStorage.setItem(OPENED_KEY, "1");
    sessionStorage.setItem(TIP_KEY, "1");
  } catch {
    /* ignore */
  }
}
