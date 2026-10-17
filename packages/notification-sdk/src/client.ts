import type {
  NotificationClientOptions,
  NotifyIntent,
  NotifyResult,
} from "./types";

/** Fail hung internal calls instead of blocking request handlers indefinitely. */
const FETCH_TIMEOUT_MS = 5000;

/**
 * Max intents per request — mirrors notification-service `NOTIFY_BATCH_MAX`.
 * Duplicated here to avoid a cross-app import from the SDK.
 */
export const NOTIFY_BATCH_MAX = 100;

function chunkIntents<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export class NotificationClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;
  private readonly bestEffort: boolean;

  constructor(opts: NotificationClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.token = opts.token;
    this.fetchImpl = opts.fetch ?? fetch;
    this.bestEffort = opts.bestEffort ?? false;
  }

  async notify(intent: NotifyIntent): Promise<NotifyResult | null> {
    return this.notifyMany([intent]);
  }

  async notifyMany(intents: NotifyIntent[]): Promise<NotifyResult | null> {
    if (intents.length === 0) {
      return { ok: true, ids: [] };
    }

    const chunks = chunkIntents(intents, NOTIFY_BATCH_MAX);
    const ids: string[] = [];
    const errors: unknown[] = [];

    for (let i = 0; i < chunks.length; i++) {
      try {
        const result = await this.postNotifications(chunks[i]!);
        ids.push(...result.ids);
      } catch (err) {
        console.error(
          `[notification-sdk] notify chunk ${i + 1}/${chunks.length} failed:`,
          err
        );
        errors.push(err);
      }
    }

    if (errors.length > 0) {
      if (this.bestEffort) {
        console.error("[notification-sdk] notify failed:", errors);
        return null;
      }
      if (errors.length === 1) {
        throw errors[0];
      }
      throw new AggregateError(
        errors,
        `Notification service failed for ${errors.length} of ${chunks.length} chunks`
      );
    }

    return { ok: true, ids };
  }

  private async postNotifications(
    intents: NotifyIntent[]
  ): Promise<NotifyResult> {
    const res = await this.fetchImpl(
      `${this.baseUrl}/internal/v1/notifications`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.token}`,
        },
        body: JSON.stringify({ notifications: intents }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Notification service ${res.status}: ${text.slice(0, 300)}`
      );
    }

    return (await res.json()) as NotifyResult;
  }

  async upsertSubscription(input: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string | null;
  }): Promise<boolean> {
    try {
      const res = await this.fetchImpl(
        `${this.baseUrl}/internal/v1/subscriptions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.token}`,
          },
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        }
      );
      return res.ok;
    } catch (err) {
      console.error("[notification-sdk] upsertSubscription failed:", err);
      return false;
    }
  }

  async deleteSubscription(input: {
    userId: string;
    endpoint?: string;
    all?: boolean;
  }): Promise<boolean> {
    try {
      const res = await this.fetchImpl(
        `${this.baseUrl}/internal/v1/subscriptions`,
        {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.token}`,
          },
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        }
      );
      return res.ok;
    } catch (err) {
      console.error("[notification-sdk] deleteSubscription failed:", err);
      return false;
    }
  }

  async getVapidPublicKey(): Promise<string | null> {
    try {
      const res = await this.fetchImpl(
        `${this.baseUrl}/internal/v1/vapid-public-key`,
        {
          headers: { Authorization: `Bearer ${this.token}` },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { publicKey?: string };
      return data.publicKey ?? null;
    } catch {
      return null;
    }
  }
}

export function createNotificationClient(
  opts: NotificationClientOptions
): NotificationClient {
  return new NotificationClient(opts);
}
