import { describe, expect, it } from "vitest";
import { PatchPreferencesSchema } from "@/app/api/preferences/route";

describe("board_handoff preferences schema", () => {
  it("accepts skipBoardIds uuid array", () => {
    const parsed = PatchPreferencesSchema.parse({
      board_handoff: { skipBoardIds: ["11111111-1111-1111-1111-111111111111"] },
    });
    expect(parsed.board_handoff?.skipBoardIds).toHaveLength(1);
  });

  it("rejects unknown keys because the schema is strict", () => {
    const result = PatchPreferencesSchema.safeParse({ unknown: true });
    expect(result.success).toBe(false);
  });

  it("rejects non-uuid skip ids", () => {
    const result = PatchPreferencesSchema.safeParse({
      board_handoff: { skipBoardIds: ["not-a-uuid"] },
    });
    expect(result.success).toBe(false);
  });
});
