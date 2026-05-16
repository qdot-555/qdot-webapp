/**
 * Maps MSG91 API/widget errors to actionable messages for developers and users.
 */

function extractMsg91Fields(error: unknown): { message?: string; code?: string } {
  if (typeof error === "string") {
    return { message: error };
  }
  if (error && typeof error === "object") {
    const obj = error as Record<string, unknown>;
    return {
      message:
        typeof obj.message === "string"
          ? obj.message
          : typeof obj.error === "string"
            ? obj.error
            : undefined,
      code:
        typeof obj.code === "string" || typeof obj.code === "number"
          ? String(obj.code)
          : undefined,
    };
  }
  return {};
}

/** True when MSG91 rejected the call due to IP allowlisting (common in local dev). */
export function isMsg91IpBlocked(error: unknown): boolean {
  const { message, code } = extractMsg91Fields(error);
  if (message?.toLowerCase() === "ipblocked") return true;
  if (code === "408" && message?.toLowerCase().includes("ip")) return true;
  if (typeof error === "string" && error.toLowerCase().includes("ipblocked")) return true;
  return false;
}

const IP_BLOCKED_USER_MESSAGE =
  "OTP could not be sent: your network IP is blocked by MSG91. If you are developing locally, add your public IP under MSG91 → Settings → API Security → IP whitelisting, or turn off IP restriction for testing. In production, use domain security for the OTP widget instead of IP-only rules.";

const IP_BLOCKED_SERVER_MESSAGE =
  "MSG91 rejected the server request (IPBlocked). Whitelist your deployment egress IP in MSG91 → Settings → API Security, or adjust API security for the widget verify API key.";

/**
 * User-facing copy for login form / toasts (widget + server).
 */
export function formatMsg91UserError(
  error: unknown,
  fallback: string,
  context: "widget" | "server" = "widget"
): string {
  if (isMsg91IpBlocked(error)) {
    return context === "server" ? IP_BLOCKED_SERVER_MESSAGE : IP_BLOCKED_USER_MESSAGE;
  }

  if (typeof error === "string" && error.length > 0) return error;
  if (error && typeof error === "object") {
    const obj = error as Record<string, unknown>;
    const candidates = [obj.message, obj.error, obj.reason];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.length > 0) {
        if (isMsg91IpBlocked({ message: candidate })) {
          return context === "server"
            ? IP_BLOCKED_SERVER_MESSAGE
            : IP_BLOCKED_USER_MESSAGE;
        }
        return candidate;
      }
    }
  }
  return fallback;
}
