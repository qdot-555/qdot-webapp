import { describe, expect, it } from "vitest";
import { scoreOption } from "@/lib/search/option-score";
import { gstStateOptions } from "@/lib/billing/gst-states";
import { TAX_RATE_OPTIONS } from "@/lib/tax-rates";

const STATES = gstStateOptions();
const terms = (o: { label: string; keywords?: string[] }) => [o.label, ...(o.keywords ?? [])];

/** Labels that match, best first, the way the picker lists them. */
function search(q: string) {
  return STATES.map((o, i) => ({ o, i, s: scoreOption(terms(o), q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.o.keywords![0]);
}

describe("searchable picker scoring", () => {
  it("shows everything for an empty search", () => {
    expect(search("")).toHaveLength(STATES.length);
  });

  it("puts states starting with the letter first: k → Karnataka, Kerala", () => {
    const hits = search("k");
    expect(hits.slice(0, 2)).toEqual(["Karnataka", "Kerala"]);
    // A word starting with k still shows, after them.
    expect(hits).toContain("Jammu and Kashmir");
    // A k in the middle of a word is noise for one letter.
    expect(hits).not.toContain("Sikkim");
  });

  it("narrows as more is typed, ignoring case", () => {
    expect(search("KER")).toEqual(["Kerala"]);
    expect(search("tamil n")).toEqual(["Tamil Nadu"]);
  });

  it("finds a state by its GST code", () => {
    expect(search("29")[0]).toBe("Karnataka");
  });

  it("matches inside a word once two letters are typed", () => {
    expect(scoreOption(["Kerala"], "ral")).toBeGreaterThan(0);
    expect(scoreOption(["Kerala"], "r")).toBe(0);
  });

  it("finds tax rates by their number", () => {
    const hits = TAX_RATE_OPTIONS.filter((o) => scoreOption([o.label], "1") === 1).map((o) => o.value);
    expect(hits).toEqual(expect.arrayContaining(["18", "1", "12", "1.5"]));
    // Each rate is offered once even though 0% sits in two groups.
    expect(new Set(TAX_RATE_OPTIONS.map((o) => o.value)).size).toBe(TAX_RATE_OPTIONS.length);
  });

  it("leaves out Foreign Country where only an Indian state fits", () => {
    expect(gstStateOptions({ withForeign: false }).some((o) => o.value === "96")).toBe(false);
    expect(STATES.some((o) => o.value === "96")).toBe(true);
  });
});
