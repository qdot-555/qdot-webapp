/** Profile fields may be null when membership exists without a profiles row (left join). */

export function getMemberInitials(
  name?: string | null,
  email?: string | null
): string {
  const trimmedName = name?.trim();
  if (trimmedName) {
    const initials = trimmedName
      .split(/\s+/)
      .map((part) => part[0])
      .filter(Boolean)
      .join("")
      .toUpperCase()
      .slice(0, 2);
    if (initials) return initials;
  }
  if (email) {
    return email.slice(0, 2).toUpperCase();
  }
  return "?";
}

export function getMemberLabel(
  displayName?: string | null,
  email?: string | null
): string {
  const trimmedName = displayName?.trim();
  if (trimmedName) return trimmedName;
  if (email) return email.split("@")[0] || email;
  return "Unknown member";
}
