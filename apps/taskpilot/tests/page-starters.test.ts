import { describe, expect, it } from "vitest";
import { startersFor } from "@/lib/help/page-starters";
import { isCapabilityQuestion } from "@/lib/help/capabilities";
import { billingQuestion } from "@/lib/help/billing-answer";
import { parseInvoiceRequest } from "@/lib/help/invoice-parse";
import { parseAction } from "@/lib/help/actions";
import { searchHelp } from "@/lib/help/search";

const PAGES = ["/billing", "/billing/invoices/new", "/catalogue", "/board/abc", "/reports", "/settings/profile", "/marketplace/shop", "/files", "/profile"];

describe("the Ask panel's suggestions", () => {
  it("follow the page they are opened on", () => {
    expect(startersFor("/billing/invoices").map((s) => s.label)).toContain("Who owes me money?");
    expect(startersFor("/board/xyz").map((s) => s.label)).toContain("Make a board");
    expect(startersFor("/files").map((s) => s.label)).toContain("What can you do?");
    // A prefix of a word is not the section: /boards-archive is not /board.
    expect(startersFor("/billingx")).toEqual(startersFor("/files"));
  });

  it("are all ones the box really answers", () => {
    for (const page of PAGES) {
      for (const starter of startersFor(page)) {
        const text = starter.text;
        if (starter.draft) {
          // An example to edit is an instruction the box can plan.
          expect(parseInvoiceRequest(text) ?? parseAction(text), `${page}: ${text}`).not.toBeNull();
        } else {
          const answered =
            isCapabilityQuestion(text) || billingQuestion(text) !== null || searchHelp(text).length > 0;
          expect(answered, `${page}: ${text}`).toBe(true);
        }
      }
    }
  });
});
