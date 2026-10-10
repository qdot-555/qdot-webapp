/**
 * The save queue's reloads: one asked for after a refused or failed save has
 * to actually happen, even when a load was already on its way.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { CatalogueSync } from "@/lib/catalogue/sync-client";

/** A fetcher whose loads finish only when the test says so. */
function controlledFetcher() {
  const calls: { resolve: () => void }[] = [];
  const fetcher = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        calls.push({ resolve });
      })
  );
  return { fetcher, calls };
}

describe("CatalogueSync.load", () => {
  it("joins a load already running when nothing was saved since it started", () => {
    const { fetcher } = controlledFetcher();
    const sync = new CatalogueSync(fetcher);
    const a = sync.load(true);
    const b = sync.load(true);
    expect(a).toBe(b);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("starts a fresh reload after a failed save instead of joining an older load", async () => {
    const { fetcher, calls } = controlledFetcher();
    const sync = new CatalogueSync(fetcher);
    void sync.load(true); // e.g. the tab came back into view

    const saved = sync.enqueue(async () => {
      throw new Error("Conflict");
    });
    // The queue settles once the reload it starts settles.
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    calls.forEach((c) => c.resolve());
    expect(await saved).toBe(false);
  });
});
