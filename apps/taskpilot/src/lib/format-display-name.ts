/**
 * Normalizes display names from OAuth providers (often ALL CAPS) for UI copy.
 */
export function formatDisplayName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return trimmed;

  const lettersOnly = trimmed.replace(/[^a-zA-Z]/g, "");
  const isAllCaps =
    lettersOnly.length > 1 && lettersOnly === lettersOnly.toUpperCase();

  if (!isAllCaps) return trimmed;

  return trimmed
    .split(/\s+/)
    .map((word) =>
      word
        .split(/(['-])/)
        .map((part) => {
          if (part === "'" || part === "-") return part;
          if (!part) return part;
          return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
        })
        .join("")
    )
    .join(" ");
}
