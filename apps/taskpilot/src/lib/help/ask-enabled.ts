/** Values that turn a switch off. */
const OFF = new Set(["0", "false", "off", "no"]);

/**
 * Whether the Ask button is shown on every signed-in page. On unless
 * `NEXT_PUBLIC_ASK_ASSISTANT` — or the older `NEXT_PUBLIC_FLOATING_ASSISTANT`,
 * which deployments may still set — is 0, false, off or no: a way to take it
 * down without a code change. The dashboard's own ask box is not affected.
 */
export function askAnywhereEnabled(): boolean {
  // Read by name, so Next.js puts each value into the browser bundle.
  const switches = [process.env.NEXT_PUBLIC_ASK_ASSISTANT, process.env.NEXT_PUBLIC_FLOATING_ASSISTANT];
  return !switches.some((raw) => raw !== undefined && OFF.has(raw.trim().toLowerCase()));
}
