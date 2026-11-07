/**
 * How well a picker option matches what was typed, best first:
 *
 *   1    a search term starts with it            "k"  → Karnataka, Kerala
 *   0.7  a word inside a term starts with it     "k"  → Jammu and Kashmir
 *   0.4  it appears anywhere (2+ letters only)   "ala" → Kerala
 *   0    no match: hidden
 *
 * One stray letter matching mid-word ("k" in Sikkim) is noise, which is why
 * plain "contains" needs at least two characters.
 */
export function scoreOption(terms: readonly string[], search: string): number {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  let best = 0;
  for (const raw of terms) {
    const term = raw.toLowerCase();
    if (term.startsWith(q)) return 1;
    if (term.split(/[^\p{L}\p{N}%.]+/u).some((w) => w.startsWith(q))) best = Math.max(best, 0.7);
    else if (q.length >= 2 && term.includes(q)) best = Math.max(best, 0.4);
  }
  return best;
}
