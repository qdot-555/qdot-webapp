/**
 * Fired on `window` once a workspace switch has landed — in the tab that made
 * it, and in every other open tab, since the active workspace is the account's,
 * not the tab's. Stores kept outside react-query (the catalogue, the Ask
 * assistant) hold one workspace's data and listen for it to drop or reload it.
 *
 * Other tabs hear of a switch through a BroadcastChannel that the app's root
 * providers open on every page (`onSwitchInAnotherTab`), so it does not depend
 * on which stores happen to be loaded.
 */
export const WORKSPACE_SWITCHED_EVENT = "taskpilot:workspace-switched";

const CHANNEL = "taskpilot:workspace";

let channel: BroadcastChannel | null = null;
const elsewhere = new Set<() => void>();

function open(): BroadcastChannel | null {
  if (channel || typeof window === "undefined" || typeof BroadcastChannel === "undefined") return channel;
  channel = new BroadcastChannel(CHANNEL);
  // Node (tests, server rendering) would otherwise keep running for it.
  (channel as unknown as { unref?: () => void }).unref?.();
  // Another tab switched: this one drops what it cached for the old workspace,
  // then says so to its own listeners.
  channel.onmessage = () => {
    elsewhere.forEach((listener) => listener());
    window.dispatchEvent(new Event(WORKSPACE_SWITCHED_EVENT));
  };
  return channel;
}

/** Tells this tab and the others that the workspace has been switched. */
export function announceWorkspaceSwitch(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(WORKSPACE_SWITCHED_EVENT));
  open()?.postMessage("switched");
}

/** Starts listening for switches made in other tabs. */
export function listenForWorkspaceSwitches(): void {
  open();
}

/**
 * Runs `listener` when another tab switches workspace, before the window event
 * fires here. Returns the unsubscribe.
 */
export function onSwitchInAnotherTab(listener: () => void): () => void {
  open();
  elsewhere.add(listener);
  return () => {
    elsewhere.delete(listener);
  };
}
