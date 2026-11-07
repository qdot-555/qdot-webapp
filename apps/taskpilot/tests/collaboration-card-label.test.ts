import { describe, expect, it } from "vitest";
import { collaborationCardLabel, summarizeCollaborations } from "@/lib/tasks/collaboration-card-label";

const row = (status: string, extra: { waitingNote?: string | null; columnKind?: string | null } = {}) => ({
  status,
  waitingNote: extra.waitingNote ?? null,
  columnKind: extra.columnKind ?? "active",
});

describe("the 🤝 chip on a task card", () => {
  it("shows nothing when no collaboration is running", () => {
    expect(summarizeCollaborations([])).toBeNull();
    expect(summarizeCollaborations([row("revoked"), row("declined")])).toBeNull();
  });

  it("counts running collaborations and names the most urgent state", () => {
    const s = summarizeCollaborations([row("active"), row("active", { waitingNote: "materials" }), row("on_hold"), row("revoked")])!;
    expect(s).toMatchObject({ running: 3, waiting: 1, onHold: 1, active: 2 });
    expect(collaborationCardLabel(s)).toEqual({ state: "1 waiting", title: "3 collaborations: 2 active, 1 on hold, 1 waiting" });
  });

  it("invited before on hold; all done when every running one is done", () => {
    expect(collaborationCardLabel(summarizeCollaborations([row("pending")])!).state).toBe("invited");
    expect(collaborationCardLabel(summarizeCollaborations([row("pending"), row("active")])!).state).toBe("1 invited");
    expect(collaborationCardLabel(summarizeCollaborations([row("on_hold"), row("active")])!).state).toBe("on hold");
    expect(collaborationCardLabel(summarizeCollaborations([row("active", { columnKind: "done" }), row("active", { columnKind: "done" })])!).state).toBe("all done");
    expect(collaborationCardLabel(summarizeCollaborations([row("active")])!).state).toBeNull();
  });
});
