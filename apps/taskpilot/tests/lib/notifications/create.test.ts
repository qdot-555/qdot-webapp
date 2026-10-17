import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const notifyMany = vi.hoisted(() =>
  vi.fn(async () => ({ ok: true as const, ids: ["n1"] }))
);
const getNotificationClient = vi.hoisted(() =>
  vi.fn(() => ({
    notifyMany,
  }))
);

const selectWhere = vi.hoisted(() => vi.fn(async () => [] as unknown[]));

vi.mock("@/lib/notifications/client", () => ({
  getNotificationClient: () => getNotificationClient(),
}));

vi.mock("@/data/store", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (...args: unknown[]) => selectWhere(...args),
      }),
    }),
  },
}));

describe("createNotifications", () => {
  const prevNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    notifyMany.mockClear();
    getNotificationClient.mockReset();
    getNotificationClient.mockReturnValue({ notifyMany });
    selectWhere.mockReset();
    selectWhere.mockResolvedValue([]);
    process.env.NODE_ENV = "test";
  });

  afterEach(() => {
    process.env.NODE_ENV = prevNodeEnv;
    vi.clearAllMocks();
  });

  it("emits via SDK only and fills meta.href", async () => {
    const { createNotifications } = await import(
      "@/lib/notifications/create"
    );

    await createNotifications([
      {
        recipientUserId: "018f0000-0000-7000-8000-000000000001",
        type: "task_created",
        title: "Task created",
        recipientKind: "member",
        entityType: "task",
        entityId: "018f0000-0000-7000-8000-000000000002",
        meta: { boardId: "b1", taskId: "018f0000-0000-7000-8000-000000000002" },
      },
    ]);

    expect(notifyMany).toHaveBeenCalledOnce();
    const intents = notifyMany.mock.calls[0]![0];
    expect(intents).toHaveLength(1);
    expect(intents[0].meta?.href).toBe(
      "/board/b1?task=018f0000-0000-7000-8000-000000000002"
    );
    expect(intents[0].type).toBe("task_created");
    expect(intents[0].deliverPush).toBe(true);
  });

  it("sets deliverPush false when recipient disabled that category", async () => {
    selectWhere.mockResolvedValueOnce([
      {
        userId: "018f0000-0000-7000-8000-000000000001",
        preferences: {
          notifications: {
            browserPush: {
              messages: true,
              tasks: false,
              mentions: true,
              invitations: true,
            },
          },
        },
      },
    ]);

    const { createNotifications } = await import(
      "@/lib/notifications/create"
    );

    await createNotifications([
      {
        recipientUserId: "018f0000-0000-7000-8000-000000000001",
        type: "task_created",
        title: "Task created",
        meta: { href: "/dashboard" },
      },
    ]);

    expect(notifyMany.mock.calls.at(-1)?.[0]?.[0]?.deliverPush).toBe(false);
  });

  it("no-ops on empty input without calling SDK", async () => {
    const { createNotifications } = await import(
      "@/lib/notifications/create"
    );
    await createNotifications([]);
    expect(notifyMany).not.toHaveBeenCalled();
    expect(selectWhere).not.toHaveBeenCalled();
  });

  it("warns and returns in non-production when service is unconfigured", async () => {
    getNotificationClient.mockReturnValue(null);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { createNotifications } = await import(
      "@/lib/notifications/create"
    );

    await expect(
      createNotifications([
        {
          recipientUserId: "018f0000-0000-7000-8000-000000000001",
          type: "task_created",
          title: "Task created",
          meta: { href: "/dashboard" },
        },
      ])
    ).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("NOTIFICATION_SERVICE_URL/TOKEN unset")
    );
    expect(notifyMany).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("throws in production when service is unconfigured", async () => {
    process.env.NODE_ENV = "production";
    getNotificationClient.mockReturnValue(null);
    const { createNotifications } = await import(
      "@/lib/notifications/create"
    );

    await expect(
      createNotifications([
        {
          recipientUserId: "018f0000-0000-7000-8000-000000000001",
          type: "task_created",
          title: "Task created",
          meta: { href: "/dashboard" },
        },
      ])
    ).rejects.toThrow(/NOTIFICATION_SERVICE_URL\/TOKEN unset/);

    expect(notifyMany).not.toHaveBeenCalled();
  });

  it("does not throw on configured-client notify failures; logs instead", async () => {
    notifyMany.mockRejectedValueOnce(new Error("Notification service 503"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { createNotifications } = await import(
      "@/lib/notifications/create"
    );

    const result = await createNotifications([
      {
        recipientUserId: "018f0000-0000-7000-8000-000000000001",
        type: "task_created",
        title: "Task created",
        meta: { href: "/dashboard" },
      },
    ]);

    expect(result).toEqual({
      ok: false,
      error: expect.any(Error),
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringMatching(/post-commit emit failed \(1 intents: task_created\)/),
      expect.any(Error)
    );
    errorSpy.mockRestore();
  });
});
