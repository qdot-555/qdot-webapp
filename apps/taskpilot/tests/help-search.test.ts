import { describe, expect, it } from "vitest";
import { searchHelp } from "@/lib/help/search";
import { HELP_TOPICS, STARTER_QUESTIONS } from "@/lib/help/registry";

const ids = (query: string) => searchHelp(query).map((topic) => topic.id);

describe("searchHelp", () => {
  it("answers questions asked the way people ask them", () => {
    // Each of these is a question in the words someone would actually type,
    // rather than the words the topic happens to be written in.
    const asked: [string, string][] = [
      ["how do i make a new board", "board-create"],
      ["add a task", "task-create"],
      ["how do i change a task's status", "task-move"],
      ["invite a colleague", "team"],
      ["who is overloaded", "workload"],
      ["my product isn't showing in the store", "shop-listing"],
      ["how do i add a product i sell", "catalogue"],
      ["does the shop take upi", "payment"],
      ["when will the order arrive", "delivery"],
      // Asked bare, GST is an invoice question; the shop's own tax topic is
      // reached by asking about an item's price.
      ["how is gst calculated", "billing-gst-split"],
      ["how is the tax on an item price worked out", "tax"],
      ["where is my cart saved", "cart-orders"],
      ["change my photo", "profile"],
      ["what can a customer see", "portal"],
      ["is there a dark mode", "dark-mode"],
      ["can i track dsc expiry", "wip-dsc"],
    ];

    for (const [question, expected] of asked) {
      expect(ids(question), question).toContain(expected);
    }
  });

  it("puts the closest topic first", () => {
    expect(ids("how do i invite someone to my team")[0]).toBe("team");
    expect(ids("why is my item missing from the shop")[0]).toBe("shop-listing");
  });

  it("says nothing at all about a subject the app has no answer for", () => {
    // The whole point. A question outside the app comes back empty so the UI can
    // admit it, instead of the nearest topic being dressed up as an answer.
    expect(searchHelp("what is the weather in bengaluru")).toEqual([]);
    expect(searchHelp("who won the cricket match")).toEqual([]);
    expect(searchHelp("write me a poem")).toEqual([]);
  });

  it("treats filler and empty questions as no question", () => {
    expect(searchHelp("")).toEqual([]);
    expect(searchHelp("   ")).toEqual([]);
    expect(searchHelp("how do i")).toEqual([]);
    expect(searchHelp("???")).toEqual([]);
  });

  it("does not reach a topic through one stray word in its answer", () => {
    // "screen" appears in several answers; on its own it identifies nothing.
    expect(searchHelp("screen")).toEqual([]);
  });

  it("keeps to the number of answers asked for", () => {
    expect(searchHelp("task", 1)).toHaveLength(1);
    expect(searchHelp("task", 0)).toEqual([]);
    expect(searchHelp("task", 2).length).toBeLessThanOrEqual(2);
  });

  it("ignores case and punctuation", () => {
    expect(ids("HOW DO I CREATE A BOARD?!")).toContain("board-create");
  });

  it("answers the same question the same way every time", () => {
    // Two topics that tie on score must not swap places between renders.
    expect(ids("settings")).toEqual(ids("settings"));
  });

  it("finds every topic from its own question", () => {
    // A topic nobody can reach is worse than no topic: it reads as written
    // documentation while never being shown to anyone.
    for (const topic of HELP_TOPICS) {
      expect(ids(topic.question), topic.id).toContain(topic.id);
    }
  });

  it("answers each of the chips offered under the box", () => {
    for (const { question } of STARTER_QUESTIONS) {
      expect(searchHelp(question), question).not.toEqual([]);
    }
  });

  it("keeps each set of topics to its own index", () => {
    // The index is built once per topic list and kept, so this is the case that
    // would break if the cache were shared: two lists, searched alternately,
    // each answering only from itself.
    const mine = [
      {
        id: "only-mine",
        question: "How do I file a mango?",
        answer: "Mangoes are filed under fruit.",
        href: "/settings/fruit",
        keywords: ["mango"],
      },
    ];

    expect(searchHelp("mango", 3, mine).map((topic) => topic.id)).toEqual(["only-mine"]);
    expect(ids("how do i make a new board")).toContain("board-create");
    expect(searchHelp("board", 3, mine)).toEqual([]);
    expect(searchHelp("mango")).toEqual([]);
    // And the same list twice gives the same answer, cached or not.
    expect(searchHelp("mango", 3, mine).map((topic) => topic.id)).toEqual(["only-mine"]);
  });
});
