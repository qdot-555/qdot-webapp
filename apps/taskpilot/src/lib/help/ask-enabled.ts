/**
 * Whether the Ask button is shown on every signed-in page. On unless
 * `NEXT_PUBLIC_ASK_ASSISTANT` is 0, false or off — a way to take it down
 * without a code change. The dashboard's own ask box is not affected.
 */
export function askAnywhereEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_ASK_ASSISTANT?.trim().toLowerCase();
  return !(raw === "0" || raw === "false" || raw === "off");
}
