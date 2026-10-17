/**
 * Decide outbox job status after attempting Web Push to zero or more endpoints.
 *
 * - No subscriptions → succeeded (inbox already written; avoid poison retry loops)
 * - At least one endpoint succeeded → succeeded (do not retry successful devices)
 * - All non-gone endpoints failed → failed (retry)
 * - Only gone/removed endpoints → succeeded
 */
export function decideOutboxOutcome(params: {
  subscriptionCount: number;
  successCount: number;
  failureCount: number;
}): "succeeded" | "failed" {
  if (params.subscriptionCount === 0) return "succeeded";
  if (params.successCount > 0) return "succeeded";
  if (params.failureCount > 0) return "failed";
  return "succeeded";
}

export function isGonePushStatus(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}
