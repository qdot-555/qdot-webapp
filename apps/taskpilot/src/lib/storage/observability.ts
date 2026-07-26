/**
 * Structured logging for storage operations (provider metrics).
 */

export type StorageLogEvent = {
  event: string;
  provider: string;
  orgId?: string | null;
  connectionId?: string | null;
  taskId?: string | null;
  kind?: string | null;
  bytes?: number;
  durationMs?: number;
  outcome: "success" | "failure" | "fallback";
  errorCode?: string;
};

export function logStorageEvent(payload: StorageLogEvent): void {
  console.info(
    JSON.stringify({
      level: "info",
      source: "storage",
      ...payload,
      ts: new Date().toISOString(),
    })
  );
}
