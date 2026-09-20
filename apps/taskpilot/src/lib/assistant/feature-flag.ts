/**
 * Feature flag for the floating Ask TaskPilot host.
 * Kill switch: NEXT_PUBLIC_FLOATING_ASSISTANT=0 (or false / off).
 * Default: enabled.
 */
export function isFloatingAssistantEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_FLOATING_ASSISTANT;
  if (raw === undefined || raw === "") return true;
  const v = raw.trim().toLowerCase();
  return v !== "0" && v !== "false" && v !== "off" && v !== "no";
}
