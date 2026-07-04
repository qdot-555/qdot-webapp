import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import {
  CARD_DENSITY_DEFAULT,
  isTaskCardExpanded,
  parseStoredCardDensity,
  storageKeyForCardDensity,
  writeStoredCardDensity,
} from "@/lib/board-card-density";

describe("board-card-density", () => {
  const boardId = "board-abc";
  const key = storageKeyForCardDensity(boardId);
  let store: Record<string, string>;

  beforeEach(() => {
    store = {};
    const localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    };
    vi.stubGlobal("window", { localStorage });
    vi.stubGlobal("localStorage", localStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to compact when nothing stored", () => {
    expect(parseStoredCardDensity(boardId)).toBe(CARD_DENSITY_DEFAULT);
    expect(parseStoredCardDensity(boardId)).toBe("compact");
  });

  it("round-trips density through localStorage", () => {
    writeStoredCardDensity(boardId, "expanded");
    expect(store[key]).toBe(JSON.stringify({ density: "expanded" }));
    expect(parseStoredCardDensity(boardId)).toBe("expanded");

    writeStoredCardDensity(boardId, "compact");
    expect(parseStoredCardDensity(boardId)).toBe("compact");
  });

  it("ignores invalid stored values", () => {
    store[key] = JSON.stringify({ density: "huge" });
    expect(parseStoredCardDensity(boardId)).toBe("compact");

    store[key] = "not-json";
    expect(parseStoredCardDensity(boardId)).toBe("compact");
  });

  it("isTaskCardExpanded respects density and overrides", () => {
    const empty = new Set<string>();
    expect(isTaskCardExpanded("t1", "compact", empty)).toBe(false);
    expect(isTaskCardExpanded("t1", "expanded", empty)).toBe(true);

    const override = new Set(["t1"]);
    expect(isTaskCardExpanded("t1", "compact", override)).toBe(true);
    expect(isTaskCardExpanded("t2", "compact", override)).toBe(false);
    expect(isTaskCardExpanded("t1", "expanded", override)).toBe(false);
    expect(isTaskCardExpanded("t2", "expanded", override)).toBe(true);
  });
});
