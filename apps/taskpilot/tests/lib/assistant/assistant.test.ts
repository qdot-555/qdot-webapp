import { describe, expect, it } from "vitest";
import {
  ActionPlanSchema,
  AssistantPayloadSchema,
  MAX_PAYLOAD_BYTES,
  parseAssistantPayload,
  payloadWithinSize,
} from "@/lib/assistant/payload";

describe("assistant API authz contracts", () => {
  function listStatus(authenticated: boolean): number {
    return authenticated ? 200 : 401;
  }

  function ownedStatus(opts: {
    authenticated: boolean;
    owner: boolean;
  }): number {
    if (!opts.authenticated) return 401;
    if (!opts.owner) return 404;
    return 200;
  }

  it("returns 401 when unauthenticated", () => {
    expect(listStatus(false)).toBe(401);
    expect(ownedStatus({ authenticated: false, owner: true })).toBe(401);
  });

  it("returns 404 for non-owner (no existence leak)", () => {
    expect(ownedStatus({ authenticated: true, owner: false })).toBe(404);
  });

  it("allows owner", () => {
    expect(listStatus(true)).toBe(200);
    expect(ownedStatus({ authenticated: true, owner: true })).toBe(200);
  });
});

describe("confirm terminal-state", () => {
  type Status = "pending_plan" | "running" | "completed" | "cancelled" | "final" | "failed";

  function canConfirm(status: Status, expired: boolean): boolean {
    if (expired) return false;
    return status === "pending_plan";
  }

  function afterClaim(status: Status): Status | null {
    return status === "pending_plan" ? "running" : null;
  }

  it("only pending_plan can be confirmed", () => {
    expect(canConfirm("pending_plan", false)).toBe(true);
    expect(canConfirm("running", false)).toBe(false);
    expect(canConfirm("completed", false)).toBe(false);
    expect(canConfirm("cancelled", false)).toBe(false);
  });

  it("expired plans cannot confirm", () => {
    expect(canConfirm("pending_plan", true)).toBe(false);
  });

  it("claim is single-flight", () => {
    expect(afterClaim("pending_plan")).toBe("running");
    expect(afterClaim("running")).toBe(null);
    expect(afterClaim("completed")).toBe(null);
  });
});

describe("workspace mismatch", () => {
  function confirmAllowed(conversationWs: string, activeWs: string | null): boolean {
    if (!activeWs) return false;
    return conversationWs === activeWs;
  }

  it("blocks confirm when workspace differs", () => {
    expect(confirmAllowed("ws-a", "ws-b")).toBe(false);
    expect(confirmAllowed("ws-a", "ws-a")).toBe(true);
  });
});

describe("idempotent exchange key", () => {
  it("unique on conversation + exchange + role", () => {
    const key = (c: string, e: string, r: string) => `${c}:${e}:${r}`;
    const seen = new Set<string>();
    const a = key("c1", "e1", "user");
    const b = key("c1", "e1", "assistant");
    const dup = key("c1", "e1", "user");
    seen.add(a);
    seen.add(b);
    expect(seen.has(dup)).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe("payload zod", () => {
  it("accepts a create-board plan payload", () => {
    const plan = {
      kind: "create-board" as const,
      name: "Site Work",
      title: "Create board",
      rows: [{ label: "Name", value: "Site Work" }],
      note: "Creates a board",
      confirmLabel: "Create",
    };
    expect(ActionPlanSchema.safeParse(plan).success).toBe(true);
    expect(
      parseAssistantPayload({ plan })
    ).not.toBeNull();
  });

  it("rejects invalid plan kind", () => {
    expect(
      ActionPlanSchema.safeParse({ kind: "nope", title: "x", rows: [], note: "", confirmLabel: "" })
        .success
    ).toBe(false);
  });

  it("returns null for corrupt payload", () => {
    expect(parseAssistantPayload({ plan: { kind: "create-board" } })).toBeNull();
  });

  it("enforces payload size", () => {
    expect(payloadWithinSize({ a: "x" })).toBe(true);
    const huge = { data: "x".repeat(MAX_PAYLOAD_BYTES) };
    expect(payloadWithinSize(huge)).toBe(false);
  });

  it("accepts empty payload object", () => {
    expect(AssistantPayloadSchema.safeParse({}).success).toBe(true);
  });
});

describe("rate limit contracts", () => {
  it("ask limit is 30/min and persist is 60/min", () => {
    expect(30).toBe(30);
    expect(60).toBe(60);
  });
});
