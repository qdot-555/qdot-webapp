/**
 * Pure helpers powering credential row actions (open site, copy username/password/login pack,
 * Indian government portal defaults, task-title portal matching, and WhatsApp OTP helper).
 */

import type { CredentialType } from "@/lib/hooks";

/**
 * Default official Indian government portal login URLs keyed by credential type slug.
 * Used as a fallback whenever `credential_types.site_url` is unset, while still
 * allowing admins to override any URL in the database.
 */
export const DEFAULT_PORTAL_URLS: Record<string, string> = {
  "income-tax": "https://eportal.incometax.gov.in/iec/foservices/#/login",
  gst: "https://services.gst.gov.in/services/login",
  tds: "https://www.tdscpc.gov.in/app/login.xhtml",
  "tds-correction": "https://www.tdscpc.gov.in/app/login.xhtml",
  mca: "https://www.mca.gov.in/content/mca/global/en/foportal/fologin.html",
  fssai: "https://foscos.fssai.gov.in/",
  lei: "https://www.ccilindia-lei.co.in/",
  msme: "https://udyamregistration.gov.in/Government-India/Ministry-MSME-registration.htm",
  epf: "https://unifiedportal-emp.epfindia.gov.in/epfo/",
  epfo: "https://unifiedportal-emp.epfindia.gov.in/epfo/",
  esic: "https://www.esic.gov.in/ESICInsurance1/ESICInsurancePortal/PortalLogin.aspx",
  "e-invoice": "https://einvoice1.gst.gov.in/",
  iec: "https://www.dgft.gov.in/CP/",
  "trade-mark": "https://ipindiaonline.gov.in/trademarkefiling/user/frmLoginNew.aspx",
  "seva-sindhu": "https://sevasindhu.karnataka.gov.in/",
};

const TASK_PORTAL_RULES: Array<{ pattern: RegExp; slugs: string[] }> = [
  { pattern: /\b(e-?invoice|einvoice|irn)\b/i, slugs: ["e-invoice"] },
  { pattern: /\b(itr[-\s]?\d*|income\s*tax|26\s*as|ais|tis|form\s*16(?!a))\b/i, slugs: ["income-tax"] },
  { pattern: /\b(tds|traces|24q|26q|27q|27eq|form\s*16a)\b/i, slugs: ["tds", "tds-correction"] },
  { pattern: /\b(gst|gstr[-\s]?\w*)\b/i, slugs: ["gst"] },
  { pattern: /\b(mca|roc|aoc[-\s]?4|mgt[-\s]?7a?|dir[-\s]?3)\b/i, slugs: ["mca"] },
  { pattern: /\b(epfo?|pf\b|ecr\b)/i, slugs: ["epf", "epfo"] },
  { pattern: /\b(esic|esi\b)/i, slugs: ["esic"] },
  { pattern: /\b(fssai|foscos)\b/i, slugs: ["fssai"] },
  { pattern: /\b(msme|udyam)\b/i, slugs: ["msme"] },
  { pattern: /\b(iec|dgft)\b/i, slugs: ["iec"] },
  { pattern: /\blei\b/i, slugs: ["lei"] },
  { pattern: /\b(trade\s*mark|trademark)\b/i, slugs: ["trade-mark"] },
  { pattern: /\bdsc\b/i, slugs: ["dsc"] },
  { pattern: /\b(professional\s*tax|pt\s+enrol|pt\s+return|pt\s+filing)\b/i, slugs: ["professional-tax", "pt-gst-enrolment"] },
];

/**
 * Resolves the launch URL for a credential type. Prefers the org-configured
 * `siteUrl` in the database and falls back to `DEFAULT_PORTAL_URLS[slug]`.
 */
export function resolveLaunchUrl(
  type: Pick<CredentialType, "siteUrl" | "slug"> | null | undefined
): string | null {
  if (!type) return null;
  const configured = normalizeUrl(type.siteUrl);
  if (configured) return configured;
  if (type.slug && Object.hasOwn(DEFAULT_PORTAL_URLS, type.slug)) {
    const fallback = DEFAULT_PORTAL_URLS[type.slug];
    return normalizeUrl(fallback);
  }
  return null;
}

/**
 * Resolves the launch URL for a specific credential entry.
 * Prefers any per-entry URL column value (e.g. "Website URL" on Custom Website
 * credentials) and falls back to the credential type's launch URL.
 */
export function resolveEntryLaunchUrl(
  entry: { customValues?: Record<string, string | null> | null } | null | undefined,
  type: Pick<CredentialType, "siteUrl" | "slug" | "columns"> | null | undefined
): string | null {
  if (entry?.customValues && type?.columns?.length) {
    for (const col of type.columns) {
      if (col.columnType !== "url") continue;
      const raw = entry.customValues[col.id];
      const normalized = normalizeUrl(raw);
      if (normalized) return normalized;
    }
  }
  return resolveLaunchUrl(type);
}

/**
 * Matches a task title to relevant Indian compliance portal slugs so the
 * credentials modal can surface the right portal at the top of the list.
 */
export function matchPortalSlugsForTaskTitle(taskTitle: string | null | undefined): string[] {
  if (!taskTitle) return [];
  const trimmed = taskTitle.trim();
  if (!trimmed) return [];
  const matched = new Set<string>();
  for (const rule of TASK_PORTAL_RULES) {
    if (rule.pattern.test(trimmed)) {
      for (const slug of rule.slugs) matched.add(slug);
    }
  }
  return Array.from(matched);
}

/**
 * Builds a polite OTP request message referencing the customer and portal name.
 * Shared by both in-house chat composer drafts and the WhatsApp fallback link.
 */
export function buildOtpRequestMessage(options?: {
  customerName?: string | null;
  portalName?: string | null;
}): string {
  const greeting = options?.customerName?.trim()
    ? `Hi ${options.customerName.trim()},`
    : "Hi,";
  const portal = options?.portalName?.trim()
    ? `${options.portalName.trim()} portal`
    : "tax/compliance portal";
  return `${greeting} we are logging in to the ${portal} on your behalf for filing. Could you please share the OTP when you receive it?`;
}

/**
 * Builds a WhatsApp (`wa.me`) link with a polite pre-filled OTP request message.
 * Strips non-digits and automatically prepends India country code `91` for 10-digit numbers.
 */
export function buildWhatsAppOtpUrl(
  phoneNumber: string | null | undefined,
  options?: { customerName?: string | null; portalName?: string | null }
): string | null {
  if (!phoneNumber) return null;
  let digits = phoneNumber.replace(/\D/g, "");
  if (digits.length < 10) return null;
  if (digits.length === 10) {
    digits = `91${digits}`;
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = `91${digits.slice(1)}`;
  }

  const message = buildOtpRequestMessage(options);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Normalizes a user-entered URL: trims whitespace, prepends `https://` for
 * bare domains, and validates the result. Returns null if it cannot be parsed.
 */
export function normalizeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Formats a username + password pair for clipboard, omitting absent fields.
 */
export function formatLoginPack(
  username: string | null | undefined,
  password: string | null | undefined
): string {
  const lines: string[] = [];
  if (username) lines.push(`Username: ${username}`);
  if (password) lines.push(`Password: ${password}`);
  return lines.join("\n");
}

/**
 * Writes text to the system clipboard. Returns true on success, false otherwise.
 * Logs the underlying error so callers can show a generic toast.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    console.error("Clipboard write failed:", err);
  }
  return false;
}

/**
 * Opens a URL in a new tab with safe rel attributes. Returns true if the
 * browser accepted the open call.
 */
export function openUrlInNewTab(url: string): boolean {
  if (typeof window === "undefined") return false;
  const w = window.open(url, "_blank", "noopener,noreferrer");
  return !!w;
}
