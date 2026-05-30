import { describe, expect, it } from "vitest";
import { getDashboardGreeting } from "@/lib/dashboard-greeting";

describe("getDashboardGreeting", () => {
  it("returns morning before noon", () => {
    expect(getDashboardGreeting(new Date("2026-01-01T09:00:00"))).toBe(
      "Good morning"
    );
  });

  it("returns afternoon before 5pm", () => {
    expect(getDashboardGreeting(new Date("2026-01-01T14:00:00"))).toBe(
      "Good afternoon"
    );
  });

  it("returns evening after 5pm", () => {
    expect(getDashboardGreeting(new Date("2026-01-01T18:00:00"))).toBe(
      "Good evening"
    );
  });
});
