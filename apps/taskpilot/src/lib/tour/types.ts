export interface TourStep {
  id: string;
  element: string;
  title: string;
  description: string;
  side?: "top" | "right" | "bottom" | "left" | "over";
}

export type TourRequirement = "orgAdmin" | "customer";

export interface TourDefinition {
  id: string;
  match: (pathname: string) => boolean;
  steps: TourStep[];
  /** Optional access hint — page layout already gates navigation. */
  requires?: TourRequirement;
}
