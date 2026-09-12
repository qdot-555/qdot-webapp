/**
 * The rules a file has to pass to be attached to a question.
 *
 * Both sides are checked here — the picker's own check and the server's re-check
 * — because they are the only thing standing between the answering service and
 * whatever somebody drops on the page, and the browser's copy can be bypassed.
 */

import { describe, expect, it } from "vitest";
import {
  ACCEPTED_TYPES,
  ACCEPT_ATTRIBUTE,
  MAX_BASE64_LENGTH,
  MAX_BYTES,
  MAX_FILES,
  PREVIEW_TEXT_LIMIT,
  acceptPayload,
  attachmentProblem,
  decodeText,
  formatSize,
  previewKind,
  toDataUrl,
  toPayload,
} from "@/lib/help/attachments";

const png = (size: number) => ({ name: "bill.png", type: "image/png", size });

describe("formatSize", () => {
  it("counts bytes, then KB, then MB, the way a file manager does", () => {
    expect(formatSize(0)).toBe("0 B");
    expect(formatSize(900)).toBe("900 B");
    expect(formatSize(2048)).toBe("2 KB");
    expect(formatSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});

describe("attachmentProblem", () => {
  it("accepts every type the picker offers", () => {
    for (const type of ACCEPTED_TYPES) {
      expect(attachmentProblem({ name: `a.${type}`, type, size: 1000 }, 0)).toBeNull();
      // The picker's accept list and the check agree, so nothing choosable is
      // then refused.
      expect(ACCEPT_ATTRIBUTE).toContain(type);
    }
  });

  it("refuses a type nobody here can read, and says which ones it can", () => {
    const problem = attachmentProblem(
      { name: "plan.docx", type: "application/vnd.openxmlformats", size: 500 },
      0
    );
    expect(problem).toContain("plan.docx");
    expect(problem).toContain("PDF");
  });

  it("refuses a file over the limit and quotes both sizes", () => {
    const problem = attachmentProblem(png(MAX_BYTES + 1), 0);
    expect(problem).toContain("3.0 MB");
  });

  it("takes one exactly on the limit", () => {
    expect(attachmentProblem(png(MAX_BYTES), 0)).toBeNull();
  });

  it("refuses an empty file rather than sending nothing", () => {
    expect(attachmentProblem(png(0), 0)).toContain("empty");
  });

  it("refuses one too many, and says to remove one", () => {
    expect(attachmentProblem(png(1000), MAX_FILES - 1)).toBeNull();
    expect(attachmentProblem(png(1000), MAX_FILES)).toContain("Remove one");
  });
});

describe("toPayload", () => {
  it("drops the local id and size, keeping only what the model is sent", () => {
    expect(
      toPayload([
        { id: "a-1", name: "bill.png", size: 12, mimeType: "image/png", data: "AAA" },
      ])
    ).toEqual([{ name: "bill.png", mimeType: "image/png", data: "AAA" }]);
  });
});

describe("previewKind", () => {
  it("has a way of showing every type the picker accepts", () => {
    // No "cannot preview this" case, because a chip that will not open leaves
    // somebody guessing whether they attached the right file.
    for (const type of ACCEPTED_TYPES) {
      expect(["image", "pdf", "text"], type).toContain(previewKind(type));
    }
    expect(previewKind("image/webp")).toBe("image");
    expect(previewKind("application/pdf")).toBe("pdf");
    expect(previewKind("text/csv")).toBe("text");
  });
});

describe("toDataUrl", () => {
  it("puts the type back on the front, so the browser knows what it has", () => {
    expect(toDataUrl({ mimeType: "image/png", data: "AAAA" })).toBe(
      "data:image/png;base64,AAAA"
    );
  });
});

describe("decodeText", () => {
  it("reads the bytes back as UTF-8, not one byte per character", () => {
    // A rupee sign is three bytes. Decoded byte by byte it would come out as
    // three wrong characters, on exactly the kind of file a seller attaches.
    const original = "item,price\nCement Bag,₹450\n";
    const encoded = btoa(
      String.fromCharCode(...new TextEncoder().encode(original))
    );
    expect(decodeText(encoded)).toEqual({ text: original, truncated: false });
  });

  it("shows the start of a long file and says there is more", () => {
    const long = "x".repeat(PREVIEW_TEXT_LIMIT + 500);
    const decoded = decodeText(btoa(long));
    expect(decoded?.text).toHaveLength(PREVIEW_TEXT_LIMIT);
    expect(decoded?.truncated).toBe(true);
  });

  it("gives up rather than printing rubbish", () => {
    expect(decodeText("not base64 !!!")).toBeNull();
  });
});

describe("acceptPayload", () => {
  // A real PNG header, base64-encoded, because the server checks that the bytes
  // match the type they claim to be.
  const one = { name: "bill.png", mimeType: "image/png", data: "iVBORw0KGgoAAAA" };
  const note = { name: "note.txt", mimeType: "text/plain", data: "aGVsbG8=" };

  it("treats nothing attached as nothing to read, not as a refusal", () => {
    expect(acceptPayload(undefined)).toEqual([]);
    expect(acceptPayload([])).toEqual([]);
  });

  it("passes a file the picker would have allowed", () => {
    expect(acceptPayload([one])).toEqual([one]);
  });

  it("refuses more files than the limit", () => {
    expect(acceptPayload([one, one, one])).toBeNull();
  });

  it("refuses a type the picker never offered", () => {
    expect(
      acceptPayload([{ name: "x.exe", mimeType: "application/x-msdownload", data: "AA" }])
    ).toBeNull();
  });

  it("refuses base64 longer than the byte limit allows, and empty data", () => {
    expect(
      acceptPayload([{ ...one, data: "A".repeat(MAX_BASE64_LENGTH + 1) }])
    ).toBeNull();
    expect(acceptPayload([{ ...one, data: "" }])).toBeNull();
  });

  it("refuses data that is not base64 at all", () => {
    // The browser sends base64. Anything else did not come from the browser, and
    // there is no reason to hand it on to the model to find out what it is.
    expect(acceptPayload([{ ...one, data: "not base64 !!!" }])).toBeNull();
    expect(acceptPayload([{ ...one, data: "iVBORw0KGgo=extra" }])).toBeNull();
  });

  it("refuses bytes that are not the type they claim to be", () => {
    // `mimeType` is a claim: the picker guessed it from the extension, and a
    // request that did not come from the picker can say anything. A PDF labelled
    // as a PNG would be forwarded to the model under the wrong label.
    expect(acceptPayload([{ ...one, data: "JVBERi0xLjcK" }])).toBeNull();
    expect(
      acceptPayload([{ name: "x.pdf", mimeType: "application/pdf", data: "iVBORw0KGgo" }])
    ).toBeNull();
  });

  it("takes text and CSV at their word, because they have no signature", () => {
    expect(acceptPayload([note])).toEqual([note]);
    expect(
      acceptPayload([{ name: "rows.csv", mimeType: "text/csv", data: "YSxiLGMK" }])
    ).toEqual([{ name: "rows.csv", mimeType: "text/csv", data: "YSxiLGMK" }]);
  });
});
