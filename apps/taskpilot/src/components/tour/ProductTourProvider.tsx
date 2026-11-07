"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { driver, type Driver } from "driver.js";
import "driver.js/dist/driver.css";
import { TOUR_SESSION_KEY, type TourSessionState } from "@/lib/tour/constants";
import { findTourForPath } from "@/lib/tour/registry";
import type { TourDefinition } from "@/lib/tour/types";
import {
  isTourEligiblePath,
  shouldAutoStartTour,
  waitForElement,
} from "@/lib/tour/tour-utils";
import { useUpdateUserPreferences, useUserPreferences } from "@/lib/hooks/useUserPreferences";

interface ProductTourContextValue {
  startTour: () => void;
  endTour: () => void;
  isTourActive: boolean;
  canTakeTour: boolean;
}

const ProductTourContext = createContext<ProductTourContextValue | null>(null);

function readSession(): TourSessionState | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = sessionStorage.getItem(TOUR_SESSION_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as TourSessionState;
  } catch {
    return null;
  }
}

function writeSession(state: TourSessionState | null): void {
  if (typeof window === "undefined") {
    return;
  }

  if (state === null) {
    sessionStorage.removeItem(TOUR_SESSION_KEY);
    return;
  }

  sessionStorage.setItem(TOUR_SESSION_KEY, JSON.stringify(state));
}

export function useProductTour(): ProductTourContextValue {
  const context = useContext(ProductTourContext);
  if (!context) {
    throw new Error("useProductTour must be used within ProductTourProvider");
  }
  return context;
}

export function ProductTourProvider({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const updatePreferences = useUpdateUserPreferences();

  const driverRef = useRef<Driver | null>(null);
  const autoStartAttemptedRef = useRef<string | null>(null);
  const runningTourRef = useRef(false);
  const tourFinishedRef = useRef(false);
  const suppressDismissRef = useRef(false);
  const runTourRef = useRef<
    (tour: TourDefinition, stepIndex: number, markComplete: boolean) => Promise<void>
  >(async () => {});
  const [isTourActive, setIsTourActive] = useState(false);

  const currentTour = findTourForPath(pathname);
  const tourPreferencesEnabled = isTourEligiblePath(pathname);
  const { data: preferences, isLoading: preferencesLoading } = useUserPreferences({
    enabled: tourPreferencesEnabled,
  });

  const destroyDriver = useCallback(() => {
    suppressDismissRef.current = true;
    driverRef.current?.destroy();
    driverRef.current = null;
    setIsTourActive(false);
  }, []);

  const markTourCompleted = useCallback(
    (tourId: string) => {
      tourFinishedRef.current = true;
      writeSession(null);
      destroyDriver();
      updatePreferences.mutate({
        patch: {
          product_tour: {
            completed: { [tourId]: true },
          },
        },
        silent: true,
      });
    },
    [destroyDriver, updatePreferences]
  );

  const markTourDismissed = useCallback(() => {
    tourFinishedRef.current = true;
    writeSession(null);
    destroyDriver();
    updatePreferences.mutate({
      patch: { product_tour: { dismissed: true } },
      silent: true,
    });
  }, [destroyDriver, updatePreferences]);

  const runTour = useCallback(
    async (tour: TourDefinition, stepIndex: number, markComplete: boolean) => {
      if (runningTourRef.current || tourFinishedRef.current) {
        return;
      }

      runningTourRef.current = true;

      try {
        const steps = tour.steps.slice(stepIndex);
        if (steps.length === 0) {
          if (markComplete) {
            markTourCompleted(tour.id);
          }
          return;
        }

        const firstStep = steps[0];
        const element = await waitForElement(firstStep.element);
        if (!element) {
          if (markComplete) {
            markTourCompleted(tour.id);
          }
          return;
        }

        destroyDriver();

        const driverSteps = steps.map((step, localIndex) => ({
          element: step.element,
          popover: {
            title: step.title,
            description: step.description,
            side: step.side ?? "bottom",
            popoverClass: "taskpilot-tour-popover",
            onNextClick: (
              _element: Element | undefined,
              _driveStep: unknown,
              opts: { driver: Driver }
            ) => {
              const globalIdx = stepIndex + localIndex;
              const isLastOverall = globalIdx === tour.steps.length - 1;

              if (isLastOverall) {
                if (markComplete) {
                  markTourCompleted(tour.id);
                } else {
                  writeSession(null);
                  suppressDismissRef.current = true;
                  opts.driver.destroy();
                  driverRef.current = null;
                  setIsTourActive(false);
                }
                return;
              }

              writeSession({ active: true, tourId: tour.id, stepIndex: globalIdx + 1 });
              opts.driver.moveNext();
            },
          },
        }));

        const instance = driver({
          showProgress: true,
          progressText: "{{current}} of {{total}}",
          nextBtnText: "Next",
          prevBtnText: "Back",
          doneBtnText: "Done",
          popoverClass: "taskpilot-tour-popover",
          allowClose: true,
          overlayOpacity: 0.55,
          onCloseClick: () => {
            markTourDismissed();
          },
          onDestroyed: () => {
            if (suppressDismissRef.current) {
              suppressDismissRef.current = false;
              return;
            }
            driverRef.current = null;
            setIsTourActive(false);
          },
          steps: driverSteps,
        });

        driverRef.current = instance;
        setIsTourActive(true);
        writeSession({ active: true, tourId: tour.id, stepIndex });
        instance.drive(0);
      } finally {
        runningTourRef.current = false;
      }
    },
    [destroyDriver, markTourCompleted, markTourDismissed]
  );

  // Declared before the effects that call it, so it is current when they run.
  useEffect(() => {
    runTourRef.current = runTour;
  }, [runTour]);

  const startTour = useCallback(() => {
    const tour = findTourForPath(pathname);
    if (!tour) {
      return;
    }

    tourFinishedRef.current = false;
    autoStartAttemptedRef.current = tour.id;
    writeSession({ active: true, tourId: tour.id, stepIndex: 0 });
    destroyDriver();
    void runTour(tour, 0, true);
  }, [destroyDriver, pathname, runTour]);

  const endTour = useCallback(() => {
    markTourDismissed();
  }, [markTourDismissed]);

  useEffect(() => {
    if (tourFinishedRef.current) {
      return;
    }

    const session = readSession();
    if (!session?.active || !currentTour || session.tourId !== currentTour.id) {
      return;
    }

    if (driverRef.current?.isActive()) {
      return;
    }

    void runTourRef.current(currentTour, session.stepIndex, true);
  }, [currentTour, pathname]);

  useEffect(() => {
    if (!currentTour || preferencesLoading || tourFinishedRef.current) {
      return;
    }

    if (autoStartAttemptedRef.current === currentTour.id) {
      return;
    }

    if (!shouldAutoStartTour(preferences?.product_tour, currentTour.id)) {
      return;
    }

    const session = readSession();
    if (session?.active && session.tourId === currentTour.id) {
      return;
    }

    autoStartAttemptedRef.current = currentTour.id;

    const timer = window.setTimeout(() => {
      tourFinishedRef.current = false;
      writeSession({ active: true, tourId: currentTour.id, stepIndex: 0 });
      void runTourRef.current(currentTour, 0, true);
    }, 600);

    return () => {
      window.clearTimeout(timer);
    };
  }, [currentTour, pathname, preferences, preferencesLoading]);

  useEffect(() => {
    autoStartAttemptedRef.current = null;
  }, [pathname]);

  useEffect(() => {
    return () => {
      destroyDriver();
    };
  }, [destroyDriver]);

  const value: ProductTourContextValue = {
    startTour,
    endTour,
    isTourActive,
    canTakeTour: currentTour !== null,
  };

  return <ProductTourContext.Provider value={value}>{children}</ProductTourContext.Provider>;
}
