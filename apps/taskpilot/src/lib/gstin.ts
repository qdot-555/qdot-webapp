/**
 * The GSTIN check character. The 15th character of every GSTIN is worked out
 * from the first 14 (mod-36, weights 1 and 2 alternating), so a mistyped letter
 * or digit almost always shows up as a wrong last character. The GST portal
 * rejects a GSTIN that fails it, so catch it when the GSTIN is typed in.
 */

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The check character for a GSTIN's first 14 characters, or null if they are not all 0-9 / A-Z. */
export function gstinCheckChar(first14: string): string | null {
  const s = first14.toUpperCase();
  if (s.length !== 14) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARS.indexOf(s.charAt(i));
    if (v < 0) return null;
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CHARS.charAt((36 - (sum % 36)) % 36);
}

/** Whether a 15-character GSTIN's last character matches the other 14. */
export function gstinChecksumOk(gstin: string): boolean {
  const g = gstin.trim().toUpperCase();
  return g.length === 15 && gstinCheckChar(g.slice(0, 14)) === g.charAt(14);
}

export const GSTIN_CHECKSUM_MESSAGE =
  "This GSTIN doesn't pass the GSTIN check: one of its characters is probably mistyped. Copy it from the GST certificate.";

/** A zod-friendly check: true when empty, or not shaped like a GSTIN (the format check reports that), or the checksum matches. */
export function gstinChecksumOkOrEmpty(value: string | null | undefined, pattern: RegExp): boolean {
  const g = value?.trim().toUpperCase() ?? "";
  return g === "" || !pattern.test(g) || gstinChecksumOk(g);
}
