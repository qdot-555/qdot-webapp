import { isValidGstin, normalizeGstin } from "@/lib/identity/setu-gst";
import { isValidPan, normalizePan } from "@/lib/identity/setu-pan";

/**
 * GSTIN structure: 2-digit state + 10-char PAN + entity + Z + checksum.
 * Returns the embedded PAN when the GSTIN is valid; otherwise null.
 */
export function extractPanFromGstin(gstin: string): string | null {
  const normalized = normalizeGstin(gstin);
  if (!isValidGstin(normalized)) return null;
  return normalized.slice(2, 12);
}

/**
 * Returns true when both IDs are valid and the GSTIN embeds the given PAN.
 * If either value is empty/invalid, returns true (no conflict to report).
 */
export function gstinMatchesPan(
  gstin: string | null | undefined,
  pan: string | null | undefined
): boolean {
  const rawGstin = typeof gstin === "string" ? gstin.trim() : "";
  const rawPan = typeof pan === "string" ? pan.trim() : "";
  if (!rawGstin || !rawPan) return true;

  const normalizedGstin = normalizeGstin(rawGstin);
  const normalizedPan = normalizePan(rawPan);
  if (!isValidGstin(normalizedGstin) || !isValidPan(normalizedPan)) {
    return true;
  }

  return extractPanFromGstin(normalizedGstin) === normalizedPan;
}
