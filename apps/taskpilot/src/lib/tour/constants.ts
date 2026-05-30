export const TOUR_SESSION_KEY = "taskpilot:tour:v2";

export interface TourSessionState {
  active: boolean;
  tourId: string;
  stepIndex: number;
}
