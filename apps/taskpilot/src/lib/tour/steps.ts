import { getAllTourStepsFlat } from "@/lib/tour/tour-utils";
import type { TourStep } from "@/lib/tour/types";

/** @deprecated Use tour registry — kept for backward compatibility in tests. */
export type TourRoute = "/dashboard" | "board" | "/reports" | "/settings";

export type { TourStep };

export function getTourSteps(): TourStep[] {
  return getAllTourStepsFlat();
}
