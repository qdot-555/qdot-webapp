import { describe, expect, it } from "vitest";
import {
  decideOutboxOutcome,
  isGonePushStatus,
} from "../src/lib/delivery-outcome";

describe("decideOutboxOutcome", () => {
  it("succeeds when there are no subscriptions", () => {
    expect(
      decideOutboxOutcome({
        subscriptionCount: 0,
        successCount: 0,
        failureCount: 0,
      })
    ).toBe("succeeded");
  });

  it("succeeds when at least one endpoint succeeds (partial failure)", () => {
    expect(
      decideOutboxOutcome({
        subscriptionCount: 3,
        successCount: 1,
        failureCount: 2,
      })
    ).toBe("succeeded");
  });

  it("fails when every non-gone endpoint fails", () => {
    expect(
      decideOutboxOutcome({
        subscriptionCount: 2,
        successCount: 0,
        failureCount: 2,
      })
    ).toBe("failed");
  });

  it("succeeds when all endpoints were gone (no success, no failure)", () => {
    expect(
      decideOutboxOutcome({
        subscriptionCount: 2,
        successCount: 0,
        failureCount: 0,
      })
    ).toBe("succeeded");
  });
});

describe("isGonePushStatus", () => {
  it("treats 404 and 410 as gone", () => {
    expect(isGonePushStatus(404)).toBe(true);
    expect(isGonePushStatus(410)).toBe(true);
    expect(isGonePushStatus(500)).toBe(false);
    expect(isGonePushStatus(undefined)).toBe(false);
  });
});
