/**
 * "What can you do?" — matched narrowly, answered honestly.
 *
 * Two things are worth pinning. The phrases people actually type have to be
 * recognised, because the alternative reply is "I don't have an answer for that"
 * from a helper being asked what it is for. And a real question must not be
 * swallowed by the match, because that answer would be a generic list instead of
 * the page the person was looking for.
 */

import { describe, expect, it } from "vitest";
import { capabilities, isCapabilityQuestion } from "@/lib/help/capabilities";

describe("isCapabilityQuestion", () => {
  it("recognises the question however it is phrased", () => {
    for (const asked of [
      "what can you do",
      "What can you do?",
      "what can u do",
      "what all can you do",
      "what you will do",
      "what you does",
      "what do you do",
      "how can you help me",
      "can you help",
      "who are you",
      "what can i ask",
      "what are your capabilities",
      "help",
      "help me",
    ]) {
      expect(isCapabilityQuestion(asked), asked).toBe(true);
    }
  });

  it("leaves a real question to the help index", () => {
    // Each of these has a page behind it, and a generic list of everything would
    // be a worse answer than the one page they asked for.
    for (const asked of [
      "how do i create a board",
      "what can you do with a board",
      "can you help me invite ravi@example.com",
      "what is a workspace",
      "help me create a board",
      "who are the admins in my team",
      "",
    ]) {
      expect(isCapabilityQuestion(asked), asked).toBe(false);
    }
  });
});

describe("capabilities", () => {
  it("lists only what is wired up, and every limit that matters", () => {
    const answer = capabilities();
    expect(answer.can).toHaveLength(6);
    // The six are: answering from the index, a draft invoice or quotation,
    // billing figures, reading an order, creating something on confirmation,
    // and reading an attached file.
    expect(answer.can.join(" ")).toMatch(/link to the page/);
    expect(answer.can.join(" ")).toMatch(/draft invoice or quotation/);
    expect(answer.can.join(" ")).toMatch(/billing figures/);
    expect(answer.can.join(" ")).toMatch(/order/i);
    expect(answer.can.join(" ")).toMatch(/board, a column, a task/);
    expect(answer.can.join(" ")).toMatch(/PDF/);

    const limits = answer.limits.join(" ");
    expect(limits).toMatch(/nothing is written until you press Confirm/i);
    expect(limits).toMatch(/do not make figures up/i);
    expect(limits).toMatch(/outside this app/i);
  });

  it("promises nothing it cannot do", () => {
    const said = [capabilities().lead, ...capabilities().can].join(" ");
    // No deleting, no payments, no editing what is already there — none of that
    // is built, and a list is read as a promise.
    expect(said).not.toMatch(/delete|remove|pay|refund|edit|rename/i);
  });

  it("offers an invoice only as a draft, and never says a payment was taken", () => {
    // A misread message must not use up an invoice number or record money, so
    // the box only ever saves drafts, and says so before it is asked.
    const said = [capabilities().lead, ...capabilities().can].join(" ");
    expect(said).toMatch(/draft invoice/);
    expect(said).not.toMatch(/issue an invoice|record a payment|charged|payment/i);
    expect(capabilities().limits.join(" ")).toMatch(/saved as a draft/);
  });
});
