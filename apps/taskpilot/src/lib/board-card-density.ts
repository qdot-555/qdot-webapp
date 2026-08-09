/**
 * Per-board default card density (compact vs expanded).
 * Per-card overrides live in component state and are cleared by expand/collapse all.
 */

const CARD_DENSITY_PREFIX = "taskpilot:cardDensity:v1:";

export const CARD_DENSITY_DEFAULT: CardDensity = "compact";

export const CARD_DENSITIES = ["compact", "expanded"] as const;

export type CardDensity = (typeof CARD_DENSITIES)[number];

function isCardDensity(v: string): v is CardDensity {
  return (CARD_DENSITIES as readonly string[]).includes(v);
}

export function storageKeyForCardDensity(boardId: string): string {
  return `${CARD_DENSITY_PREFIX}${boardId}`;
}

export function parseStoredCardDensity(boardId: string): CardDensity {
  if (typeof window === "undefined") return CARD_DENSITY_DEFAULT;
  try {
    const raw = window.localStorage.getItem(storageKeyForCardDensity(boardId));
    if (!raw) return CARD_DENSITY_DEFAULT;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && "density" in parsed) {
      const density = (parsed as { density: unknown }).density;
      if (typeof density === "string" && isCardDensity(density)) return density;
    }
  } catch {
    /* ignore */
  }
  return CARD_DENSITY_DEFAULT;
}

export function writeStoredCardDensity(boardId: string, density: CardDensity): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storageKeyForCardDensity(boardId),
      JSON.stringify({ density })
    );
  } catch {
    /* ignore */
  }
}

/**
 * Whether a card is expanded given board default density and per-card overrides.
 * Overrides flip the default for that task id.
 */
export function isTaskCardExpanded(
  taskId: string,
  density: CardDensity,
  overrides: ReadonlySet<string>
): boolean {
  const defaultExpanded = density === "expanded";
  return overrides.has(taskId) ? !defaultExpanded : defaultExpanded;
}
