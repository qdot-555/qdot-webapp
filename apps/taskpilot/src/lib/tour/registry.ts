import { boardTour } from "@/lib/tour/tours/board";
import { dashboardTour } from "@/lib/tour/tours/dashboard";
import { onboardingTour } from "@/lib/tour/tours/onboarding";
import { portalBoardTour, portalHubTour } from "@/lib/tour/tours/portal";
import { profileStandaloneTour } from "@/lib/tour/tours/profile";
import { allReportsTours } from "@/lib/tour/tours/reports";
import { allSettingsTours } from "@/lib/tour/tours/settings";
import type { TourDefinition } from "@/lib/tour/types";

/**
 * All contextual tours, ordered most-specific paths first within each area.
 * `findTourForPath` returns the first matching definition.
 */
export const TOUR_REGISTRY: readonly TourDefinition[] = [
  portalBoardTour,
  boardTour,
  profileStandaloneTour,
  onboardingTour,
  dashboardTour,
  portalHubTour,
  ...allReportsTours,
  ...allSettingsTours,
];

export function findTourForPath(pathname: string): TourDefinition | null {
  for (const tour of TOUR_REGISTRY) {
    if (tour.match(pathname)) {
      return tour;
    }
  }
  return null;
}

export function getAllTours(): TourDefinition[] {
  return [...TOUR_REGISTRY];
}

export function getTourById(tourId: string): TourDefinition | null {
  return TOUR_REGISTRY.find((tour) => tour.id === tourId) ?? null;
}
