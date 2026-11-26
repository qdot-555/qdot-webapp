/**
 * Fired on `window` once a workspace switch has landed — in the tab that made
 * it, and in every other open tab, since the active workspace is the account's,
 * not the tab's. Stores kept outside react-query (the catalogue, the Ask
 * assistant) hold one workspace's data and listen for it to drop or reload it.
 */
export const WORKSPACE_SWITCHED_EVENT = "taskpilot:workspace-switched";

const CHANNEL = "taskpilot:workspace";

let channel: BroadcastChannel | null = null;

function open(): BroadcastChannel | null {
  if (channel || typeof window === "undefined" || typeof BroadcastChannel === "undefined") return channel;
  channel = new BroadcastChannel(CHANNEL);
  // Node (tests, server rendering) would otherwise keep running for it.
  (channel as unknown as { unref?: () => void }).unref?.();
  // Another tab switched: this one says so to its own listeners.
  channel.onmessage = () => window.dispatchEvent(new Event(WORKSPACE_SWITCHED_EVENT));
  return channel;
}

/** Tells this tab and the others that the workspace has been switched. */
export function announceWorkspaceSwitch(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(WORKSPACE_SWITCHED_EVENT));
  open()?.postMessage("switched");
}

/**
 * Starts listening for switches made in other tabs. Called by every store that
 * listens for the event, so a tab hears the others as soon as one is loaded.
 */
export function listenForWorkspaceSwitches(): void {
  open();
}
