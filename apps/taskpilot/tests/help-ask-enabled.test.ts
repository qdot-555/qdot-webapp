import { afterEach, describe, expect, it, vi } from "vitest";
import { askAnywhereEnabled } from "@/lib/help/ask-enabled";

describe("the Ask button's off switch", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is on when nothing is set", () => {
    vi.stubEnv("NEXT_PUBLIC_ASK_ASSISTANT", undefined as unknown as string);
    vi.stubEnv("NEXT_PUBLIC_FLOATING_ASSISTANT", undefined as unknown as string);
    expect(askAnywhereEnabled()).toBe(true);
  });

  it.each(["0", "false", "off", "no", " No "])("is off when NEXT_PUBLIC_ASK_ASSISTANT is %j", (value) => {
    vi.stubEnv("NEXT_PUBLIC_ASK_ASSISTANT", value);
    expect(askAnywhereEnabled()).toBe(false);
  });

  it("still honours the older NEXT_PUBLIC_FLOATING_ASSISTANT", () => {
    vi.stubEnv("NEXT_PUBLIC_ASK_ASSISTANT", undefined as unknown as string);
    vi.stubEnv("NEXT_PUBLIC_FLOATING_ASSISTANT", "0");
    expect(askAnywhereEnabled()).toBe(false);
  });

  it("stays on for 1 or true", () => {
    vi.stubEnv("NEXT_PUBLIC_ASK_ASSISTANT", "1");
    vi.stubEnv("NEXT_PUBLIC_FLOATING_ASSISTANT", "true");
    expect(askAnywhereEnabled()).toBe(true);
  });
});
