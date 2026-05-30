import { describe, expect, it } from "vitest";
import {
  parseMentions,
  serializeMention,
  stripMentions,
  uniqueMentions,
} from "@/lib/mentions/token";

const UID = "11111111-1111-1111-1111-111111111111";
const UID2 = "22222222-2222-2222-2222-222222222222";

describe("mention token", () => {
  it("serializes a member mention", () => {
    expect(serializeMention({ type: "member", id: UID, label: "Jane Doe" })).toBe(
      `@[Jane Doe](member:${UID})`
    );
  });

  it("serializes a customer mention", () => {
    expect(
      serializeMention({ type: "customer", id: UID, label: "Acme Inc" })
    ).toBe(`@[Acme Inc](customer:${UID})`);
  });

  it("sanitizes labels that contain brackets or newlines", () => {
    const token = serializeMention({
      type: "member",
      id: UID,
      label: "Jane [the] \n Doe",
    });
    expect(token).toBe(`@[Jane the Doe](member:${UID})`);
  });

  it("falls back to Unknown for empty labels", () => {
    expect(serializeMention({ type: "member", id: UID, label: "  " })).toBe(
      `@[Unknown](member:${UID})`
    );
  });

  it("parses multiple mentions with positions", () => {
    const text = `Hi @[Jane](member:${UID}) and @[Acme](customer:${UID2})!`;
    const parsed = parseMentions(text);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ type: "member", id: UID, label: "Jane" });
    expect(parsed[1]).toMatchObject({
      type: "customer",
      id: UID2,
      label: "Acme",
    });
    expect(text.slice(parsed[0].start, parsed[0].end)).toBe(parsed[0].raw);
  });

  it("returns empty array for null/empty/plain text", () => {
    expect(parseMentions(null)).toEqual([]);
    expect(parseMentions("")).toEqual([]);
    expect(parseMentions("no mentions here")).toEqual([]);
  });

  it("ignores malformed tokens", () => {
    expect(parseMentions("@[Jane](member:not-a-uuid)")).toEqual([]);
    expect(parseMentions("@[Jane](other:" + UID + ")")).toEqual([]);
  });

  it("dedupes by type+id, keeping the first label", () => {
    const text = `@[Jane](member:${UID}) @[Jane Doe](member:${UID}) @[Acme](customer:${UID})`;
    const unique = uniqueMentions(text);
    expect(unique).toEqual([
      { type: "member", id: UID, label: "Jane" },
      { type: "customer", id: UID, label: "Acme" },
    ]);
  });

  it("strips mentions to plain @Label form", () => {
    const text = `Hi @[Jane](member:${UID}), see @[Acme](customer:${UID2}).`;
    expect(stripMentions(text)).toBe("Hi @Jane, see @Acme.");
  });

  it("round-trips serialize -> parse", () => {
    const entity = { type: "customer" as const, id: UID2, label: "Globex" };
    const parsed = parseMentions(serializeMention(entity));
    expect(parsed[0]).toMatchObject(entity);
  });
});
