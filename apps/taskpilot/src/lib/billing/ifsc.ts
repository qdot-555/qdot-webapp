/**
 * Bank branch lookup by IFSC, through Razorpay's free public IFSC directory
 * (https://ifsc.razorpay.com). Called from the server only, so the browser
 * never talks to a third party and answers can be cached.
 */

export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export type IfscBranch = {
  ifsc: string;
  bank: string;
  branch: string;
  city: string;
  district: string;
  state: string;
  address: string;
};

export type IfscResult = { found: true; branch: IfscBranch } | { found: false };

/** Upper-cased and trimmed, or null when it cannot be an IFSC. */
export function normalizeIfsc(raw: string | null | undefined): string | null {
  const code = (raw ?? "").trim().toUpperCase();
  return IFSC_PATTERN.test(code) ? code : null;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The directory's answer, reduced to what billing prints. Null if it is not a branch. */
export function parseIfscResponse(body: unknown, ifsc: string): IfscBranch | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const bank = text(b.BANK);
  const branch = text(b.BRANCH);
  if (!bank || !branch) return null;
  return {
    ifsc: text(b.IFSC).toUpperCase() || ifsc,
    bank,
    branch,
    city: text(b.CITY),
    district: text(b.DISTRICT),
    state: text(b.STATE),
    address: text(b.ADDRESS),
  };
}

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHED = 500;
const cache = new Map<string, { result: IfscResult; expires: number }>();

/** Test hook: forget cached answers. */
export function clearIfscCache() {
  cache.clear();
}

/**
 * Look a branch up. A known "not found" is cached like a hit; a network
 * failure or an unexpected status throws, so the caller can say "try again".
 */
export async function lookupIfsc(ifsc: string, fetchImpl: typeof fetch = fetch): Promise<IfscResult> {
  const now = Date.now();
  const hit = cache.get(ifsc);
  if (hit && hit.expires > now) return hit.result;

  const res = await fetchImpl(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`, {
    signal: AbortSignal.timeout(5000),
    headers: { Accept: "application/json" },
  });
  let result: IfscResult;
  if (res.status === 404) {
    result = { found: false };
  } else if (res.ok) {
    const branch = parseIfscResponse(await res.json().catch(() => null), ifsc);
    // A 200 with no readable branch is the directory misbehaving (a maintenance
    // page, a cut-off body), not an answer: thrown, so it is never cached.
    if (!branch) throw new Error("IFSC directory sent an answer that could not be read");
    result = { found: true, branch };
  } else {
    throw new Error(`IFSC directory answered ${res.status}`);
  }

  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as string);
  cache.set(ifsc, { result, expires: now + TTL_MS });
  return result;
}
