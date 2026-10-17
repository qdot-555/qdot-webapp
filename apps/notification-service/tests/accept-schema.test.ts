import { describe, expect, it } from "vitest";
import {
  isMetaWithinLimit,
  META_MAX_JSON_LENGTH,
  NOTIFY_BATCH_MAX,
} from "../src/lib/accept-limits";
import {
  IntentSchema,
  NotifyBatchSchema,
} from "../src/lib/accept-schema";

describe("notification accept limits", () => {
  const base = {
    recipientUserId: "11111111-1111-4111-8111-111111111111",
    type: "task_created",
    title: "Hello",
  };

  it("exports a 4KB meta cap and batch max of 100", () => {
    expect(META_MAX_JSON_LENGTH).toBe(4096);
    expect(NOTIFY_BATCH_MAX).toBe(100);
  });

  it("rejects oversized meta via shared IntentSchema", () => {
    const meta = { href: "/dashboard", blob: "x".repeat(META_MAX_JSON_LENGTH) };
    expect(isMetaWithinLimit(meta)).toBe(false);
    expect(IntentSchema.safeParse({ ...base, meta }).success).toBe(false);
    expect(
      NotifyBatchSchema.safeParse({ notifications: [{ ...base, meta }] }).success
    ).toBe(false);
  });

  it("accepts meta at or under the limit", () => {
    const meta = { href: "/board/1" };
    expect(isMetaWithinLimit(meta)).toBe(true);
    expect(
      NotifyBatchSchema.safeParse({ notifications: [{ ...base, meta }] }).success
    ).toBe(true);
  });

  it("rejects batches above NOTIFY_BATCH_MAX", () => {
    const notifications = Array.from({ length: NOTIFY_BATCH_MAX + 1 }, () => ({
      ...base,
    }));
    expect(NotifyBatchSchema.safeParse({ notifications }).success).toBe(false);
  });

  it("accepts a batch at NOTIFY_BATCH_MAX", () => {
    const notifications = Array.from({ length: NOTIFY_BATCH_MAX }, () => ({
      ...base,
    }));
    expect(NotifyBatchSchema.safeParse({ notifications }).success).toBe(true);
  });
});
