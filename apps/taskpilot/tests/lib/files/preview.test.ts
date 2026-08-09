import { describe, expect, it } from "vitest";
import {
  isInlinePreviewContentType,
  previewModeForContentType,
  safeContentTypeForInline,
} from "@/lib/files/preview";

describe("file preview helpers", () => {
  it("classifies allowlisted images and pdf", () => {
    expect(previewModeForContentType("image/jpeg")).toBe("image");
    expect(previewModeForContentType("image/png; charset=binary")).toBe("image");
    expect(previewModeForContentType("application/pdf")).toBe("pdf");
  });

  it("rejects unsupported types", () => {
    expect(previewModeForContentType("image/heic")).toBe("none");
    expect(previewModeForContentType("application/vnd.ms-excel")).toBe("none");
    expect(previewModeForContentType(null)).toBe("none");
    expect(previewModeForContentType(undefined)).toBe("none");
  });

  it("gates inline disposition", () => {
    expect(isInlinePreviewContentType("image/webp")).toBe(true);
    expect(isInlinePreviewContentType("text/html")).toBe(false);
    expect(safeContentTypeForInline("application/pdf")).toBe("application/pdf");
    expect(safeContentTypeForInline("text/html")).toBe("application/octet-stream");
  });
});
