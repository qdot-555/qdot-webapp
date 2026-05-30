import { describe, expect, it } from "vitest";
import { getAllTours, findTourForPath, getTourById } from "@/lib/tour/registry";
import { getTourSteps } from "@/lib/tour/steps";
import {
  isTourCompleted,
  isTourEligiblePath,
  isTourGloballyDismissed,
  shouldAutoStartTour,
} from "@/lib/tour/tour-utils";

describe("tour registry", () => {
  const tours = getAllTours();

  it("registers unique tour ids with non-empty steps", () => {
    expect(tours.length).toBeGreaterThanOrEqual(29);

    const ids = new Set<string>();
    for (const tour of tours) {
      expect(tour.id).toBeTruthy();
      expect(tour.steps.length).toBeGreaterThan(0);
      expect(ids.has(tour.id)).toBe(false);
      ids.add(tour.id);

      for (const step of tour.steps) {
        expect(step.id).toBeTruthy();
        expect(step.element).toBeTruthy();
        expect(step.title).toBeTruthy();
        expect(step.description).toBeTruthy();
      }
    }
  });

  it("resolves representative pathnames to expected tours", () => {
    expect(findTourForPath("/dashboard")?.id).toBe("dashboard");
    expect(findTourForPath("/board/abc-123")?.id).toBe("board");
    expect(findTourForPath("/onboarding")?.id).toBe("onboarding");
    expect(findTourForPath("/reports")?.id).toBe("reports.hub");
    expect(findTourForPath("/reports/team-workload")?.id).toBe("reports.team-workload");
    expect(findTourForPath("/reports/tasks")?.id).toBe("reports.tasks");
    expect(findTourForPath("/settings")?.id).toBe("settings.hub");
    expect(findTourForPath("/settings/team")?.id).toBe("settings.team");
    expect(findTourForPath("/settings/client")?.id).toBe("settings.client");
    expect(findTourForPath("/portal")?.id).toBe("portal.hub");
    expect(findTourForPath("/portal/board/abc")?.id).toBe("portal.board");
    expect(findTourForPath("/profile/standalone")?.id).toBe("profile.standalone");
  });

  it("does not match redirect-only or unknown paths", () => {
    expect(findTourForPath("/board")).toBeNull();
    expect(findTourForPath("/board/abc/workflow")).toBeNull();
    expect(findTourForPath("/login")).toBeNull();
    expect(findTourForPath("/settings/workload")).toBeNull();
  });

  it("looks up tours by id", () => {
    expect(getTourById("dashboard")?.steps.length).toBe(11);
    expect(getTourById("unknown")).toBeNull();
  });
});

describe("product tour steps (backward compat)", () => {
  it("returns flattened steps from all tours", () => {
    const steps = getTourSteps();
    expect(steps.length).toBeGreaterThan(20);
    expect(steps.some((step) => step.id === "dashboard-brand")).toBe(true);
  });
});

describe("product tour utils", () => {
  it("detects tour-eligible paths", () => {
    expect(isTourEligiblePath("/dashboard")).toBe(true);
    expect(isTourEligiblePath("/settings/profile")).toBe(true);
    expect(isTourEligiblePath("/login")).toBe(false);
  });

  it("tracks per-tour completion", () => {
    expect(isTourCompleted(undefined, "dashboard")).toBe(false);
    expect(isTourCompleted({ completed: { dashboard: true } }, "dashboard")).toBe(true);
    expect(isTourCompleted({ completed: { dashboard: true } }, "settings.team")).toBe(false);
  });

  it("migrates legacy dashboard_completed to core tours", () => {
    const legacy = { dashboard_completed: true };
    expect(isTourCompleted(legacy, "dashboard")).toBe(true);
    expect(isTourCompleted(legacy, "board")).toBe(true);
    expect(isTourCompleted(legacy, "reports.hub")).toBe(true);
    expect(isTourCompleted(legacy, "settings.hub")).toBe(true);
    expect(isTourCompleted(legacy, "settings.team")).toBe(false);
  });

  it("respects global dismiss and auto-start rules", () => {
    expect(isTourGloballyDismissed({ dismissed: true })).toBe(true);
    expect(shouldAutoStartTour(undefined, "dashboard")).toBe(true);
    expect(shouldAutoStartTour({ dismissed: true }, "dashboard")).toBe(false);
    expect(shouldAutoStartTour({ completed: { dashboard: true } }, "dashboard")).toBe(false);
    expect(shouldAutoStartTour({ dashboard_completed: true }, "dashboard")).toBe(false);
  });
});
