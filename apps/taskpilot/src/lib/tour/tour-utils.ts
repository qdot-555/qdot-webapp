import { findTourForPath, getAllTours } from "@/lib/tour/registry";
import type { TourStep } from "@/lib/tour/types";

export interface ProductTourPreferences {  completed?: Record<string, boolean>;
  dismissed?: boolean;
  /** @deprecated Legacy linear tour flag. */
  dashboard_completed?: boolean;
}

/** Tours completed by the legacy linear product tour. */
export const LEGACY_COMPLETED_TOUR_IDS = [
  "dashboard",
  "board",
  "reports.hub",
  "settings.hub",
] as const;

export function isTourEligiblePath(pathname: string): boolean {
  return findTourForPath(pathname) !== null;
}

export function isTourCompleted(
  prefs: ProductTourPreferences | null | undefined,
  tourId: string
): boolean {
  if (prefs?.completed?.[tourId]) {
    return true;
  }

  if (prefs?.dashboard_completed && LEGACY_COMPLETED_TOUR_IDS.includes(tourId as (typeof LEGACY_COMPLETED_TOUR_IDS)[number])) {
    return true;
  }

  return false;
}

export function isTourGloballyDismissed(
  prefs: ProductTourPreferences | null | undefined
): boolean {
  return prefs?.dismissed === true;
}

export function shouldAutoStartTour(
  prefs: ProductTourPreferences | null | undefined,
  tourId: string
): boolean {
  if (isTourGloballyDismissed(prefs)) {
    return false;
  }
  return !isTourCompleted(prefs, tourId);
}

export function getGlobalStepIndex(steps: TourStep[], stepId: string): number {
  return steps.findIndex((step) => step.id === stepId);
}

export function waitForElement(selector: string, timeoutMs = 8000): Promise<Element | null> {
  if (typeof document === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const existing = document.querySelector(selector);
    if (existing) {
      resolve(existing);
      return;
    }

    const observer = new MutationObserver(() => {
      const element = document.querySelector(selector);
      if (element) {
        observer.disconnect();
        resolve(element);
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    window.setTimeout(() => {
      observer.disconnect();
      resolve(document.querySelector(selector));
    }, timeoutMs);
  });
}

/** Flat list of all steps across all tours (for backward compatibility). */
export function getAllTourStepsFlat(): TourStep[] {
  return getAllTours().flatMap((tour) => tour.steps);
}
