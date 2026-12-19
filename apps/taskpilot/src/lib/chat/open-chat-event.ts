/**
 * Window event bridge allowing surfaces outside FloatingChatHost (such as the
 * customer credentials dialog) to open an existing in-house customer chat thread
 * with an optional pre-filled composer draft without auto-sending.
 */

export const OPEN_CHAT_THREAD_EVENT = "taskpilot:open-chat-thread";

export interface OpenChatThreadDetail {
  threadId: string;
  draft?: string;
}

export function dispatchOpenChatThread(detail: OpenChatThreadDetail): void {
  if (typeof window === "undefined" || !detail.threadId) return;
  window.dispatchEvent(
    new CustomEvent<OpenChatThreadDetail>(OPEN_CHAT_THREAD_EVENT, { detail })
  );
}
