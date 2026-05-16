"use client";

/**
 * Browser-side wrapper for MSG91's web OTP widget.
 *
 * MSG91 ships their web SDK only as a CDN script
 * (`https://verify.msg91.com/otp-provider.js`). When initialised with
 * `exposeMethods: true`, it installs the following globals on `window`:
 *   - `sendOtp(identifier, success?, failure?)`
 *   - `verifyOtp(otp, success?, failure?, reqId?)`
 *   - `retryOtp(channel, success?, failure?, reqId?)`
 *
 * NOTE: the npm package `@msg91comm/sendotp-sdk` is React-Native-only and
 * targets `sendOtpMobile`, which is gated by the dashboard's "Mobile
 * Integration" flag. We deliberately do NOT use it for the web — the CDN
 * widget is the only supported web path.
 *
 * The widget tracks the OTP `reqId` internally between send → verify, so
 * callers do not need to thread it through their state.
 *
 * The widget renders its (optional) captcha into a DOM node identified by
 * `MSG91_CAPTCHA_ELEMENT_ID`. The login page must mount an empty element
 * with that id for the widget to function when captcha is enabled in the
 * MSG91 dashboard. The element is harmless when captcha is disabled.
 */

const MSG91_SCRIPT_URL = "https://verify.msg91.com/otp-provider.js";
const MSG91_SCRIPT_DATA_ATTR = "data-msg91-otp-provider";
const MSG91_GLOBALS_TIMEOUT_MS = 5000;

/** DOM id where the MSG91 captcha (when enabled) renders. */
export const MSG91_CAPTCHA_ELEMENT_ID = "msg91-captcha";

/** Channel codes accepted by `window.retryOtp` (per MSG91 docs). */
export const MSG91_RETRY_CHANNELS = {
  sms: "11",
  voice: "4",
  email: "3",
  whatsapp: "12",
} as const;

export type Msg91RetryChannel =
  (typeof MSG91_RETRY_CHANNELS)[keyof typeof MSG91_RETRY_CHANNELS];

interface Msg91WidgetConfig {
  widgetId: string;
  tokenAuth: string;
  identifier?: string;
  exposeMethods: boolean;
  captchaRenderId: string;
  success: (data: unknown) => void;
  failure: (error: unknown) => void;
}

type Msg91Callback = (data: unknown) => void;

declare global {
  interface Window {
    initSendOTP?: (config: Msg91WidgetConfig) => void;
    sendOtp?: (
      identifier: string,
      success?: Msg91Callback,
      failure?: Msg91Callback
    ) => void;
    verifyOtp?: (
      otp: string | number,
      success?: Msg91Callback,
      failure?: Msg91Callback,
      reqId?: string
    ) => void;
    retryOtp?: (
      channel: string | null,
      success?: Msg91Callback,
      failure?: Msg91Callback,
      reqId?: string
    ) => void;
    getWidgetData?: () => unknown;
    isCaptchaVerified?: () => boolean;
  }
}

let initPromise: Promise<void> | null = null;

function loadScriptOnce(): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[${MSG91_SCRIPT_DATA_ATTR}]`
    );
    if (existing) {
      if (existing.dataset.loaded === "true") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Failed to load MSG91 widget script")),
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = MSG91_SCRIPT_URL;
    script.async = true;
    script.setAttribute(MSG91_SCRIPT_DATA_ATTR, "true");
    script.addEventListener(
      "load",
      () => {
        script.dataset.loaded = "true";
        resolve();
      },
      { once: true }
    );
    script.addEventListener(
      "error",
      () => reject(new Error("Failed to load MSG91 widget script")),
      { once: true }
    );
    document.head.appendChild(script);
  });
}

function waitForGlobals(timeoutMs = MSG91_GLOBALS_TIMEOUT_MS): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (
        typeof window.sendOtp === "function" &&
        typeof window.verifyOtp === "function" &&
        typeof window.retryOtp === "function"
      ) {
        resolve();
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(
          new Error("MSG91 widget did not expose its OTP methods in time")
        );
        return;
      }
      setTimeout(check, 50);
    };
    check();
  });
}

async function ensureInitialized(): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("MSG91 widget can only be used in the browser");
  }
  if (initPromise) {
    return initPromise;
  }

  const widgetId = process.env.NEXT_PUBLIC_MSG91_WIDGET_ID;
  const tokenAuth = process.env.NEXT_PUBLIC_MSG91_WIDGET_AUTH_TOKEN;
  if (!widgetId || !tokenAuth) {
    throw new Error(
      "MSG91 widget is not configured: missing NEXT_PUBLIC_MSG91_WIDGET_ID or NEXT_PUBLIC_MSG91_WIDGET_AUTH_TOKEN"
    );
  }

  const promise = (async () => {
    await loadScriptOnce();
    if (typeof window.initSendOTP !== "function") {
      throw new Error(
        "MSG91 script loaded but `initSendOTP` is not available"
      );
    }

    window.initSendOTP({
      widgetId,
      tokenAuth,
      exposeMethods: true,
      captchaRenderId: MSG91_CAPTCHA_ELEMENT_ID,
      success: () => {
        // Per-call success callbacks handle the JWT; this is a no-op so we
        // don't get duplicate notifications (per MSG91 docs).
      },
      failure: () => {
        // Per-call failure callbacks handle errors for the same reason.
      },
    });
    await waitForGlobals();
  })();

  initPromise = promise;
  try {
    await promise;
  } catch (err) {
    initPromise = null; // allow re-attempt on next call
    throw err;
  }
}

export interface Msg91Result {
  readonly ok: boolean;
  readonly error?: string;
}

export interface Msg91VerifyResult {
  readonly accessToken?: string;
  readonly error?: string;
}

/**
 * Pre-loads the MSG91 widget script and runs `initSendOTP`. Safe to call
 * multiple times — initialization is memoised. Call this from the login
 * page as soon as the OTP form is shown so that the captcha (when enabled
 * in the dashboard) renders into `MSG91_CAPTCHA_ELEMENT_ID` *before* the
 * user clicks "Send OTP", giving them a chance to solve it first.
 *
 * Returns `{ ok: true }` on success. On failure (network, missing config,
 * timeout) returns `{ ok: false, error }`.
 */
export async function msg91PrewarmWidget(): Promise<Msg91Result> {
  try {
    await ensureInitialized();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to initialize MSG91 widget",
    };
  }
}

/** Returns whether the user has solved the (optional) reCAPTCHA challenge. */
export function msg91IsCaptchaVerified(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.isCaptchaVerified !== "function") return true;
  try {
    return Boolean(window.isCaptchaVerified());
  } catch {
    return false;
  }
}

function pickAccessToken(data: unknown): string | undefined {
  if (typeof data === "string" && data.length > 0) return data;
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    const top = [obj.accessToken, obj["access-token"], obj.message, obj.jwt, obj.token];
    for (const candidate of top) {
      if (typeof candidate === "string" && candidate.length > 0) return candidate;
    }
    if (obj.data && typeof obj.data === "object") {
      const inner = obj.data as Record<string, unknown>;
      const innerCandidates = [
        inner.accessToken,
        inner["access-token"],
        inner.message,
        inner.jwt,
        inner.token,
      ];
      for (const candidate of innerCandidates) {
        if (typeof candidate === "string" && candidate.length > 0) return candidate;
      }
    }
  }
  return undefined;
}

function pickErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "string" && error.length > 0) return error;
  if (error && typeof error === "object") {
    const obj = error as Record<string, unknown>;
    const candidates = [obj.message, obj.error, obj.reason];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.length > 0) return candidate;
    }
  }
  return fallback;
}

/**
 * Sends an OTP to the given identifier.
 * The identifier must be a digits-only mobile number including the country
 * code (no leading "+"), e.g. `"919876543210"`, or an email address.
 */
export async function msg91SendOtp(identifier: string): Promise<Msg91Result> {
  try {
    await ensureInitialized();
    return await new Promise<Msg91Result>((resolve) => {
      window.sendOtp!(
        identifier,
        () => resolve({ ok: true }),
        (error) =>
          resolve({
            ok: false,
            error: pickErrorMessage(error, "Failed to send OTP"),
          })
      );
    });
  } catch (err) {
    console.error("[auth/msg91-widget] sendOtp failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to send OTP",
    };
  }
}

/**
 * Verifies the OTP entered by the user. The widget tracks the original
 * `reqId` from the most recent `sendOtp`/`retryOtp` call, so it does not
 * need to be passed in. On success, returns the JWT access token issued by
 * MSG91, which the caller should hand to our `/api/auth/msg91/verify`
 * endpoint to exchange for an application session.
 */
export async function msg91VerifyOtp(otp: string): Promise<Msg91VerifyResult> {
  try {
    await ensureInitialized();
    return await new Promise<Msg91VerifyResult>((resolve) => {
      window.verifyOtp!(
        otp,
        (data) => {
          const accessToken = pickAccessToken(data);
          if (!accessToken) {
            resolve({ error: "OTP verified but no access token was returned" });
            return;
          }
          resolve({ accessToken });
        },
        (error) =>
          resolve({
            error: pickErrorMessage(error, "Invalid or expired OTP"),
          })
      );
    });
  } catch (err) {
    console.error("[auth/msg91-widget] verifyOtp failed", err);
    return {
      error: err instanceof Error ? err.message : "Failed to verify OTP",
    };
  }
}

/**
 * Resends the OTP through the requested channel (defaults to SMS).
 * Relies on the widget's tracked `reqId` from the prior `sendOtp` call.
 */
export async function msg91RetryOtp(
  channel: Msg91RetryChannel = MSG91_RETRY_CHANNELS.sms
): Promise<Msg91Result> {
  try {
    await ensureInitialized();
    return await new Promise<Msg91Result>((resolve) => {
      window.retryOtp!(
        channel,
        () => resolve({ ok: true }),
        (error) =>
          resolve({
            ok: false,
            error: pickErrorMessage(error, "Failed to resend OTP"),
          })
      );
    });
  } catch (err) {
    console.error("[auth/msg91-widget] retryOtp failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to resend OTP",
    };
  }
}
