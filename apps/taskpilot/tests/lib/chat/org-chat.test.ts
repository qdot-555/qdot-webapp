import { describe, expect, it } from "vitest";
import {
  CHAT_NOTIFICATION_BODY,
  canCreateThreads,
  chatNotificationHref,
  chronologicalPage,
  dmPairKey,
  filterKindParam,
  idsFromPresence,
  intersectIds,
  isDeletedMessage,
  matchesInboxKind,
  presenceLabel,
  presenceStatus,
  matchesInboxTab,
  visibleInboxThreads,
  isUnreadThread,
  MAX_MESSAGE_BODY,
  MAX_MESSAGES_PAGE,
  tombstoneBody,
  aggregateMessageDelivery,
  deliveryFromReceiptRows,
  deliveryFromEligibleReceiptRows,
  deliveryTooltip,
} from "@/lib/chat/rules";
import { isOrgChatEnabled } from "@/lib/chat/feature-flag";
import {
  clampFabPosition,
  defaultFabPosition,
  FAB_SIZE,
} from "@/lib/chat/fab-position";

describe("org chat role matrix", () => {
  it("owner/admin/member can create threads", () => {
    expect(canCreateThreads("owner")).toBe(true);
    expect(canCreateThreads("admin")).toBe(true);
    expect(canCreateThreads("member")).toBe(true);
  });

  it("viewer cannot create threads", () => {
    expect(canCreateThreads("viewer")).toBe(false);
  });
});

describe("DM pair key uniqueness", () => {
  it("is order-independent", () => {
    const a = "11111111-1111-1111-1111-111111111111";
    const b = "22222222-2222-2222-2222-222222222222";
    expect(dmPairKey(a, b)).toBe(dmPairKey(b, a));
  });

  it("differs for different pairs", () => {
    const a = "11111111-1111-1111-1111-111111111111";
    const b = "22222222-2222-2222-2222-222222222222";
    const c = "33333333-3333-3333-3333-333333333333";
    expect(dmPairKey(a, b)).not.toBe(dmPairKey(a, c));
  });
});

describe("customer thread linkage", () => {
  function customerCreateStatus(opts: {
    customerExists: boolean;
    hasPortalLogin: boolean;
    role: string;
  }): number {
    if (!canCreateThreads(opts.role)) return 403;
    if (!opts.customerExists) return 404;
    if (!opts.hasPortalLogin) return 400;
    return 200;
  }

  it("rejects unlinked customer with clear 400 path", () => {
    expect(
      customerCreateStatus({
        customerExists: true,
        hasPortalLogin: false,
        role: "member",
      })
    ).toBe(400);
  });

  it("allows linked customer for member+", () => {
    expect(
      customerCreateStatus({
        customerExists: true,
        hasPortalLogin: true,
        role: "admin",
      })
    ).toBe(200);
  });

  it("forbids viewer create even with linked customer", () => {
    expect(
      customerCreateStatus({
        customerExists: true,
        hasPortalLogin: true,
        role: "viewer",
      })
    ).toBe(403);
  });
});

describe("portal create gate", () => {
  function portalPostAllowed(isStaffMember: boolean, role?: string): boolean {
    if (!isStaffMember) return false;
    return canCreateThreads(role ?? "member");
  }

  it("portal-only users cannot create threads", () => {
    expect(portalPostAllowed(false)).toBe(false);
  });

  it("staff members can create", () => {
    expect(portalPostAllowed(true, "member")).toBe(true);
  });
});

describe("kind taxonomy filters", () => {
  it("maps inbox filters to exclusive kinds", () => {
    expect(filterKindParam("all")).toBeUndefined();
    expect(filterKindParam("dm")).toBe("dm");
    expect(filterKindParam("customer")).toBe("customer");
    expect(filterKindParam("group")).toBe("group");
  });
});

describe("message limits", () => {
  it("caps body length", () => {
    expect(MAX_MESSAGE_BODY).toBe(4000);
  });
});

describe("unread from last_read_at", () => {
  it("marks unread when never read", () => {
    expect(isUnreadThread(new Date("2026-01-02"), null)).toBe(true);
  });

  it("marks read when lastRead catches lastMessage", () => {
    const t = new Date("2026-01-02");
    expect(isUnreadThread(t, t)).toBe(false);
  });

  it("marks unread when message is newer", () => {
    expect(
      isUnreadThread(new Date("2026-01-03"), new Date("2026-01-02"))
    ).toBe(true);
  });
});

describe("notification deep link", () => {
  it("opens staff hub on dashboard", () => {
    expect(chatNotificationHref("member", "t1")).toBe("/dashboard?chat=t1");
  });

  it("opens portal hub for customers", () => {
    expect(chatNotificationHref("customer", "t1")).toBe("/portal?chat=t1");
  });
});

describe("org chat feature flag", () => {
  it("defaults on", () => {
    const prev = process.env.NEXT_PUBLIC_ORG_CHAT;
    const legacy = process.env.NEXT_PUBLIC_FLOATING_ASSISTANT;
    delete process.env.NEXT_PUBLIC_ORG_CHAT;
    delete process.env.NEXT_PUBLIC_FLOATING_ASSISTANT;
    expect(isOrgChatEnabled()).toBe(true);
    process.env.NEXT_PUBLIC_ORG_CHAT = prev;
    process.env.NEXT_PUBLIC_FLOATING_ASSISTANT = legacy;
  });

  it("honors NEXT_PUBLIC_ORG_CHAT=0 without implying Home Ask is off", () => {
    const prev = process.env.NEXT_PUBLIC_ORG_CHAT;
    process.env.NEXT_PUBLIC_ORG_CHAT = "0";
    expect(isOrgChatEnabled()).toBe(false);
    process.env.NEXT_PUBLIC_ORG_CHAT = prev;
  });
});

describe("newest-page display order", () => {
  it("reverses DESC pages into chronological order", () => {
    const newestFirst = [
      { id: "c", createdAt: "2026-01-03" },
      { id: "b", createdAt: "2026-01-02" },
      { id: "a", createdAt: "2026-01-01" },
    ];
    expect(chronologicalPage(newestFirst).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("pages 50 messages", () => {
    expect(MAX_MESSAGES_PAGE).toBe(50);
  });
});

describe("tombstone mapping", () => {
  it("wipes body when deleted", () => {
    expect(tombstoneBody(new Date(), "secret")).toBe("");
    expect(isDeletedMessage(new Date())).toBe(true);
  });

  it("keeps body when live", () => {
    expect(tombstoneBody(null, "hello")).toBe("hello");
    expect(isDeletedMessage(null)).toBe(false);
  });

  it("never stores plaintext in notification copy", () => {
    expect(CHAT_NOTIFICATION_BODY).not.toMatch(/secret|hello/);
  });
});

describe("inbox tab isolation", () => {
  it("hides active threads on the archived tab", () => {
    expect(matchesInboxTab(false, "archived")).toBe(false);
    expect(matchesInboxTab(true, "archived")).toBe(true);
  });

  it("hides archived threads on the inbox tab", () => {
    expect(matchesInboxTab(true, "active")).toBe(false);
    expect(matchesInboxTab(false, "active")).toBe(true);
  });

  it("filters kind immediately without mixing lists", () => {
    expect(matchesInboxKind("dm", "all")).toBe(true);
    expect(matchesInboxKind("dm", "customer")).toBe(false);
    expect(matchesInboxKind("group", "group")).toBe(true);
    const rows = [
      { archived: false, kind: "dm" as const },
      { archived: false, kind: "customer" as const },
      { archived: true, kind: "dm" as const },
    ];
    expect(visibleInboxThreads(rows, "active", "dm")).toEqual([rows[0]]);
    expect(visibleInboxThreads(rows, "archived", "all")).toEqual([rows[2]]);
  });
});

describe("presence ids", () => {
  it("reads keys and userId metas only", () => {
    const ids = idsFromPresence({
      "user-a": [{ userId: "user-a" }],
      "user-b": [{}],
    });
    expect([...ids].sort()).toEqual(["user-a", "user-b"]);
  });

  it("intersects online ids with allowed peers", () => {
    expect(intersectIds(["a", "b", "c"], ["b", "c", "d"])).toEqual(["b", "c"]);
  });

  it("hides Offline until presence is ready", () => {
    expect(presenceStatus(false, false)).toBe("unknown");
    expect(presenceLabel(presenceStatus(false, false))).toBeNull();
    expect(presenceStatus(true, false)).toBe("offline");
    expect(presenceStatus(true, true)).toBe("online");
  });
});


describe("message delivery ticks", () => {
  it("is sent with no receipts", () => {
    // Intentionally "sent" for postMessage / callers that pass empty on purpose.
    expect(aggregateMessageDelivery([])).toEqual({
      status: "sent",
      deliveredAt: null,
      readAt: null,
    });
  });

  it("list enrichment hides ticks when there are no receipt rows", () => {
    // listMessages must use deliveryFromReceiptRows — empty ≠ displayable "sent".
    expect(deliveryFromReceiptRows([])).toBeNull();
    const d = "2026-10-03T10:00:00.000Z";
    expect(
      deliveryFromReceiptRows([{ deliveredAt: d, readAt: null }])
    ).toEqual({ status: "delivered", deliveredAt: d, readAt: null });
  });

  it("is delivered when all peers have delivered_at", () => {
    const d = "2026-10-03T10:00:00.000Z";
    expect(
      aggregateMessageDelivery([
        { deliveredAt: d, readAt: null },
        { deliveredAt: d, readAt: null },
      ])
    ).toEqual({ status: "delivered", deliveredAt: d, readAt: null });
  });

  it("is read when all peers have read_at (uses latest times)", () => {
    expect(
      aggregateMessageDelivery([
        {
          deliveredAt: "2026-10-03T10:00:00.000Z",
          readAt: "2026-10-03T10:01:00.000Z",
        },
        {
          deliveredAt: "2026-10-03T10:00:05.000Z",
          readAt: "2026-10-03T10:05:00.000Z",
        },
      ])
    ).toEqual({
      status: "read",
      deliveredAt: "2026-10-03T10:00:05.000Z",
      readAt: "2026-10-03T10:05:00.000Z",
    });
  });

  it("stays delivered if any peer has not read", () => {
    const d = "2026-10-03T10:00:00.000Z";
    expect(
      aggregateMessageDelivery([
        { deliveredAt: d, readAt: "2026-10-03T10:01:00.000Z" },
        { deliveredAt: d, readAt: null },
      ]).status
    ).toBe("delivered");
  });

  it("ignores revoked peers so they cannot block read ticks", () => {
    const d = "2026-10-03T10:00:00.000Z";
    const read = "2026-10-03T10:02:00.000Z";
    expect(
      deliveryFromEligibleReceiptRows(
        [
          { userId: "active", deliveredAt: d, readAt: read },
          { userId: "revoked", deliveredAt: d, readAt: null },
        ],
        new Set(["active"])
      )
    ).toEqual({ status: "read", deliveredAt: d, readAt: read });
  });

  it("treats all-revoked receipt peers as read (vacuous)", () => {
    const d = "2026-10-03T10:00:00.000Z";
    expect(
      deliveryFromEligibleReceiptRows(
        [{ userId: "gone", deliveredAt: d, readAt: null }],
        new Set()
      )
    ).toEqual({ status: "read", deliveredAt: d, readAt: d });
  });

  it("builds a tooltip with sent / delivered / read lines", () => {
    expect(
      deliveryTooltip({
        sentAt: "2026-10-03T10:00:00.000Z",
        deliveredAt: "2026-10-03T10:00:00.000Z",
        readAt: "2026-10-03T10:05:00.000Z",
        formatTime: (iso) => iso.slice(11, 16),
      })
    ).toBe(["Sent 10:00", "Delivered 10:00", "Read 10:05"].join("\n"));
  });
});

describe("chat FAB clamp", () => {
  it("keeps FAB inside viewport", () => {
    const p = clampFabPosition(-100, 9999, FAB_SIZE, 400, 800);
    expect(p.x).toBeGreaterThanOrEqual(20);
    expect(p.y).toBeLessThanOrEqual(800 - FAB_SIZE - 20);
  });

  it("defaults to bottom-right", () => {
    const p = defaultFabPosition(1200, 900);
    expect(p.x).toBe(1200 - FAB_SIZE - 20);
    expect(p.y).toBe(900 - FAB_SIZE - 20);
  });
});
