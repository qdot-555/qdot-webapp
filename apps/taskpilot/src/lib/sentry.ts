import * as Sentry from "@sentry/nextjs";

export function initSentry() {
  if (process.env.SENTRY_DSN && !Sentry.isInitialized()) {
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      enabled: process.env.NODE_ENV !== "development",
      tracesSampleRate: 0.1,
      debug: false,
      environment: process.env.SENTRY_ENV || process.env.NODE_ENV,
    });
  }
}

