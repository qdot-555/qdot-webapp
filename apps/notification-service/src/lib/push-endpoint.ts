/**
 * Web Push endpoint allowlist (SSRF guard).
 * Only known browser push gateways; blocks private/link-local hosts in production.
 */

const PUSH_HOST_ALLOWLIST: readonly string[] = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "web.push.apple.com",
  "notify.windows.com",
  "wns.windows.com",
];

function isNonProd(): boolean {
  return process.env.NODE_ENV !== "production";
}

function isLocalDevHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1";
}

/** Block loopback, RFC1918, link-local, and metadata-style hosts. */
export function isBlockedPushHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "metadata.google.internal" ||
    host === "::1" ||
    host.endsWith(".localhost")
  ) {
    return true;
  }

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4) return false;

  const parts = [
    Number(ipv4[1]),
    Number(ipv4[2]),
    Number(ipv4[3]),
    Number(ipv4[4]),
  ];
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function isAllowedPushHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  for (const allowed of PUSH_HOST_ALLOWLIST) {
    if (host === allowed || host.endsWith(`.${allowed}`)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true when `url` is a plausible browser Web Push subscription endpoint.
 */
export function isAllowedPushEndpoint(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.username || parsed.password) {
    return false;
  }

  const host = parsed.hostname;

  if (parsed.protocol === "http:") {
    return isNonProd() && isLocalDevHost(host);
  }

  if (parsed.protocol !== "https:") {
    return false;
  }

  if (isBlockedPushHost(host)) {
    return false;
  }

  return isAllowedPushHost(host);
}
