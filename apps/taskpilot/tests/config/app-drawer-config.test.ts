import { describe, expect, it } from "vitest";
import { isAppDrawerHrefActive } from "@/config/app-drawer-config";

describe("isAppDrawerHrefActive", () => {
  it("matches dashboard exactly", () => {
    expect(isAppDrawerHrefActive("/dashboard", "/dashboard")).toBe(true);
    expect(isAppDrawerHrefActive("/dashboard/foo", "/dashboard")).toBe(false);
  });

  it("matches board index and board detail routes", () => {
    expect(isAppDrawerHrefActive("/board", "/board")).toBe(true);
    expect(isAppDrawerHrefActive("/board/abc", "/board")).toBe(true);
  });

  it("matches nested report and settings paths", () => {
    expect(isAppDrawerHrefActive("/reports/team-workload", "/reports/team-workload")).toBe(
      true
    );
    expect(isAppDrawerHrefActive("/settings/profile", "/settings")).toBe(true);
  });
});
