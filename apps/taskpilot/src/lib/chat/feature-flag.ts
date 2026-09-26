/**
 * Feature flag for the org Messages FAB (people chat).
 * Kill switch: ORG_CHAT=0 or NEXT_PUBLIC_ORG_CHAT=0 — does NOT affect HomeAssistant.
 * Also accepts legacy NEXT_PUBLIC_FLOATING_ASSISTANT=0.
 */
export function isOrgChatEnabled(): boolean {
  const raw =
    process.env.ORG_CHAT ??
    process.env.NEXT_PUBLIC_ORG_CHAT ??
    process.env.NEXT_PUBLIC_FLOATING_ASSISTANT;
  if (raw === undefined || raw === "") return true;
  const v = raw.trim().toLowerCase();
  return v !== "0" && v !== "false" && v !== "off" && v !== "no";
}
