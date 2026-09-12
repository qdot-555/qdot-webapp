import { describe, expect, it, vi } from "vitest";
import { logAuditEvent } from "@/lib/audit/log";
import { db } from "@/data/store";

describe("logAuditEvent", () => {
  it("does not insert if actorUserId is missing", async () => {
    const insertSpy = vi.spyOn(db, "insert");
    await logAuditEvent({
      actorUserId: "",
      action: "task.created",
      entityType: "task",
      entityId: "123e4567-e89b-12d3-a456-426614174000",
    });
    expect(insertSpy).not.toHaveBeenCalled();
    insertSpy.mockRestore();
  });

  it("does not insert if entityId is missing", async () => {
    const insertSpy = vi.spyOn(db, "insert");
    await logAuditEvent({
      actorUserId: "123e4567-e89b-12d3-a456-426614174000",
      action: "task.created",
      entityType: "task",
      entityId: "",
    });
    expect(insertSpy).not.toHaveBeenCalled();
    insertSpy.mockRestore();
  });

  it("handles db insertion errors gracefully without throwing", async () => {
    const insertSpy = vi.spyOn(db, "insert").mockImplementation(() => {
      throw new Error("DB down");
    });
    await expect(
      logAuditEvent({
        actorUserId: "123e4567-e89b-12d3-a456-426614174000",
        action: "task.created",
        entityType: "task",
        entityId: "123e4567-e89b-12d3-a456-426614174000",
      })
    ).resolves.toBeUndefined();
    insertSpy.mockRestore();
  });
});
