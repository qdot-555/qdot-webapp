import { describe, expect, it } from "vitest";
import {
  REPORT_CATALOG,
  getReportByHref,
  getReportsForRole,
} from "@/lib/reports/catalog";

describe("reports catalog", () => {
  describe("getReportsForRole", () => {
    it("returns only workspace-scoped reports for non-org users", () => {
      const items = getReportsForRole(null);
      expect(items).toHaveLength(1);
      expect(items[0]?.id).toBe("team-workload");
    });

    it("returns only workspace-scoped reports for members", () => {
      const items = getReportsForRole("member");
      expect(items.map((i) => i.id)).toEqual(["team-workload"]);
    });

    it("returns only workspace-scoped reports for viewers", () => {
      const items = getReportsForRole("viewer");
      expect(items.map((i) => i.id)).toEqual(["team-workload"]);
    });

    it("returns the full catalog for admins", () => {
      const items = getReportsForRole("admin");
      expect(items.map((i) => i.id)).toEqual(REPORT_CATALOG.map((i) => i.id));
    });

    it("returns the full catalog for owners", () => {
      const items = getReportsForRole("owner");
      expect(items).toHaveLength(REPORT_CATALOG.length);
    });
  });

  describe("getReportByHref", () => {
    it("resolves an exact match", () => {
      expect(getReportByHref("/reports/tasks")?.title).toBe("Tasks");
    });

    it("resolves a nested path under a report", () => {
      expect(getReportByHref("/reports/tasks/deep")?.id).toBe("tasks");
    });

    it("resolves team workload", () => {
      expect(getReportByHref("/reports/team-workload")?.id).toBe("team-workload");
    });

    it("returns undefined for the hub root", () => {
      expect(getReportByHref("/reports")).toBeUndefined();
    });

    it("returns undefined for unrelated paths", () => {
      expect(getReportByHref("/dashboard")).toBeUndefined();
    });
  });
});
