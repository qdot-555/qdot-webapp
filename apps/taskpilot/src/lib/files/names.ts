/** Sanitize customer names for Drive folder display. */

export function sanitizeCustomerFolderBaseName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[/\\]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 80);
  return cleaned || "Customer";
}

export function customerDriveFolderName(customerName: string, customerId: string): string {
  const base = sanitizeCustomerFolderBaseName(customerName);
  const id8 = customerId.replace(/-/g, "").slice(0, 8);
  return `${base} (${id8})`;
}

export function customerFyScopeKey(customerId: string, fyKey: string): string {
  return `${customerId}:${fyKey}`;
}

export function pickCanonicalCustomerId(customerIds: string[]): string | null {
  if (customerIds.length === 0) return null;
  return [...customerIds].sort((a, b) => a.localeCompare(b))[0] ?? null;
}
