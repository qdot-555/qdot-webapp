import { describe, expect, it } from "vitest";
import {
  canCreateThreads,
  chatNotificationHref,
  dmPairKey,
  filterKindParam,
  isUnreadThread,
  MAX_MESSAGE_BODY,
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
