import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  getServerUser: vi.fn(),
}));
vi.mock("@/data/store", () => ({
  db: { select: vi.fn() },
}));

import { GET as getNotifications } from "@/app/api/notifications/route";
import { getServerUser } from "@/lib/auth";
import type { NextRequest } from "next/server";

describe("GET /api/notifications", () => {
  beforeEach(() => {
    vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as never);
  });

  it.each(["invalid", "0", "-1", "101", "1.5"])(
    "rejects invalid limit %s",
    async (limit) => {
      const req = new Request(
        `https://example.test/api/notifications?limit=${encodeURIComponent(limit)}`
      ) as NextRequest;

      const res = await getNotifications(req);

      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ ok: false });
    }
  );
});
