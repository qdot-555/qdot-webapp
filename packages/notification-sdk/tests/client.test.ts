import { describe, expect, it, vi } from "vitest";
import {
  NOTIFY_BATCH_MAX,
  createNotificationClient,
} from "../src/index";

function makeIntent(i: number) {
  return {
    recipientUserId: "11111111-1111-1111-1111-111111111111",
    type: "task_created",
    title: `Hello ${i}`,
  };
}

describe("NotificationClient", () => {
  it("posts intents to the internal API with bearer auth and timeout", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, ids: ["n1"] }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = createNotificationClient({
      baseUrl: "http://notify.test",
      token: "secret",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const result = await client.notify({
      recipientUserId: "11111111-1111-1111-1111-111111111111",
      type: "task_created",
      title: "Hello",
      meta: { href: "/dashboard" },
    });

    expect(result).toEqual({ ok: true, ids: ["n1"] });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://notify.test/internal/v1/notifications");
    expect((init as RequestInit).method).toBe("POST");
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: "Bearer secret",
    });
    expect((init as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null on failure when bestEffort", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("network down");
    });
    const client = createNotificationClient({
      baseUrl: "http://notify.test",
      token: "secret",
      fetch: fetchMock as unknown as typeof fetch,
      bestEffort: true,
    });
    const result = await client.notifyMany([
      {
        recipientUserId: "11111111-1111-1111-1111-111111111111",
        type: "task_created",
        title: "Hello",
      },
    ]);
    expect(result).toBeNull();
  });

  it("throws on failure by default (bestEffort false)", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("network down");
    });
    const client = createNotificationClient({
      baseUrl: "http://notify.test",
      token: "secret",
      fetch: fetchMock as unknown as typeof fetch,
    });
    await expect(
      client.notifyMany([
        {
          recipientUserId: "11111111-1111-1111-1111-111111111111",
          type: "task_created",
          title: "Hello",
        },
      ])
    ).rejects.toThrow("network down");
  });

  it("short-circuits empty notifyMany", async () => {
    const fetchMock = vi.fn();
    const client = createNotificationClient({
      baseUrl: "http://notify.test",
      token: "secret",
      fetch: fetchMock as unknown as typeof fetch,
    });
    await expect(client.notifyMany([])).resolves.toEqual({ ok: true, ids: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("chunks notifyMany into batches of NOTIFY_BATCH_MAX", async () => {
    expect(NOTIFY_BATCH_MAX).toBe(100);

    const fetchMock = vi.fn(async (_url, init) => {
      const body = JSON.parse(String((init as RequestInit).body)) as {
        notifications: unknown[];
      };
      const ids = body.notifications.map((_, i) => `n-${i}`);
      return new Response(JSON.stringify({ ok: true, ids }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      });
    });

    const client = createNotificationClient({
      baseUrl: "http://notify.test",
      token: "secret",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const intents = Array.from({ length: 150 }, (_, i) => makeIntent(i));
    const result = await client.notifyMany(intents);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(
      String((fetchMock.mock.calls[0]![1] as RequestInit).body)
    ) as { notifications: unknown[] };
    const secondBody = JSON.parse(
      String((fetchMock.mock.calls[1]![1] as RequestInit).body)
    ) as { notifications: unknown[] };
    expect(firstBody.notifications).toHaveLength(100);
    expect(secondBody.notifications).toHaveLength(50);
    expect(result).toEqual({
      ok: true,
      ids: [
        ...Array.from({ length: 100 }, (_, i) => `n-${i}`),
        ...Array.from({ length: 50 }, (_, i) => `n-${i}`),
      ],
    });
  });

  it("attempts remaining chunks when an earlier chunk fails", async () => {
    const fetchMock = vi.fn(async (_url, init) => {
      const body = JSON.parse(String((init as RequestInit).body)) as {
        notifications: unknown[];
      };
      if (body.notifications.length === 100) {
        throw new Error("chunk 1 down");
      }
      return new Response(
        JSON.stringify({
          ok: true,
          ids: body.notifications.map((_, i) => `ok-${i}`),
        }),
        {
          status: 202,
          headers: { "Content-Type": "application/json" },
        }
      );
    });

    const client = createNotificationClient({
      baseUrl: "http://notify.test",
      token: "secret",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const intents = Array.from({ length: 150 }, (_, i) => makeIntent(i));
    await expect(client.notifyMany(intents)).rejects.toThrow("chunk 1 down");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
