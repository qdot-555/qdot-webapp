import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  isAllowedAttachmentMimeType,
  resolveAttachmentContentType,
  maxUploadBytes,
  sanitizeFileName,
  isValidDriveId,
  isSafeDriveExternalUrl,
} from "@/lib/storage/policy";
import { signStagingToken, verifyStagingToken } from "@/lib/storage/staging-token";
import {
  buildSupabaseStagingPath,
  isValidSupabaseStagingPath,
} from "@/lib/storage/adapters/supabase";

describe("storage policy", () => {
  it("allows common document MIME types", () => {
    expect(isAllowedAttachmentMimeType("image/png")).toBe(true);
    expect(isAllowedAttachmentMimeType("application/pdf")).toBe(true);
    expect(isAllowedAttachmentMimeType("text/plain; charset=utf-8")).toBe(true);
  });

  it("rejects empty and executable types", () => {
    expect(isAllowedAttachmentMimeType("")).toBe(false);
    expect(isAllowedAttachmentMimeType("application/x-msdownload")).toBe(false);
    expect(isAllowedAttachmentMimeType("application/octet-stream")).toBe(false);
  });

  it("infers MIME from extension when browser type is empty or octet-stream", () => {
    expect(resolveAttachmentContentType("report.docx", "")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    expect(resolveAttachmentContentType("sheet.xlsx", "application/octet-stream")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(resolveAttachmentContentType("notes.pdf", "")).toBe("application/pdf");
    expect(resolveAttachmentContentType("photo.png", "image/png")).toBe("image/png");
    expect(isAllowedAttachmentMimeType(resolveAttachmentContentType("a.docx", ""))).toBe(true);
  });

  it("exposes a positive max upload size", () => {
    expect(maxUploadBytes()).toBeGreaterThan(0);
  });

  it("sanitizes path segments and control chars from filenames", () => {
    expect(sanitizeFileName("../../evil\0name.pdf")).toBe("evilname.pdf");
    expect(sanitizeFileName("...hidden")).toBe("hidden");
  });

  it("validates Drive ids and external urls", () => {
    expect(isValidDriveId("1abcDEF_-0123456789")).toBe(true);
    expect(isValidDriveId("../hack")).toBe(false);
    expect(isSafeDriveExternalUrl("https://drive.google.com/file/d/x/view")).toBe(true);
    expect(isSafeDriveExternalUrl("https://evil.com/drive.google.com")).toBe(false);
    expect(isSafeDriveExternalUrl("http://drive.google.com/x")).toBe(false);
  });
});

describe("supabase staging paths", () => {
  it("builds and validates description staging paths", () => {
    const { storagePath } = buildSupabaseStagingPath(
      "ws-1",
      "task-1",
      "user-1",
      "description",
      "report.pdf"
    );
    expect(storagePath).toContain("description-staging");
    expect(isValidSupabaseStagingPath("ws-1", "task-1", "user-1", "description", storagePath)).toBe(
      true
    );
    expect(isValidSupabaseStagingPath("ws-1", "task-1", "other", "description", storagePath)).toBe(
      false
    );
  });

  it("builds and validates conversation staging paths", () => {
    const { storagePath } = buildSupabaseStagingPath(
      "ws-1",
      "task-1",
      "user-1",
      "conversation",
      "note.pdf"
    );
    expect(storagePath).toContain("conversation-staging");
    expect(isValidSupabaseStagingPath("ws-1", "task-1", "user-1", "conversation", storagePath)).toBe(
      true
    );
    expect(isValidSupabaseStagingPath("ws-1", "task-1", "user-1", "description", storagePath)).toBe(
      false
    );
  });

  it("builds and validates delegation staging paths", () => {
    const { storagePath } = buildSupabaseStagingPath(
      "ws-1",
      "task-1",
      "user-1",
      "delegation",
      "note.txt"
    );
    expect(storagePath).toContain("/staging/");
    expect(isValidSupabaseStagingPath("ws-1", "task-1", "user-1", "delegation", storagePath)).toBe(
      true
    );
  });
});

describe("staging tokens", () => {
  const base = {
    provider: "supabase" as const,
    connectionId: null,
    handle: "ws/task/staging/user/sess/file.pdf",
    taskId: "00000000-0000-4000-8000-000000000001",
    uploaderUserId: "00000000-0000-4000-8000-000000000002",
    kind: "description" as const,
    fileName: "file.pdf",
    contentType: "application/pdf",
    sizeBytes: 1234,
    checksum: null,
  };

  it("round-trips a conversation staging token", () => {
    const token = signStagingToken({ ...base, kind: "conversation" });
    const payload = verifyStagingToken(token);
    expect(payload?.kind).toBe("conversation");
  });

  it("rejects tampered tokens", () => {
    const token = signStagingToken(base);
    const [body] = token.split(".");
    expect(verifyStagingToken(`${body}.fakesig`)).toBeNull();
  });

  it("rejects expired tokens", () => {
    const token = signStagingToken({ ...base, exp: Date.now() - 1000 });
    expect(verifyStagingToken(token)).toBeNull();
  });
});

describe("secret-box (fail-closed)", () => {
  const prev = process.env.STORAGE_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.STORAGE_ENCRYPTION_KEY = "a".repeat(32);
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.STORAGE_ENCRYPTION_KEY;
    else process.env.STORAGE_ENCRYPTION_KEY = prev;
  });

  it("encrypts and decrypts with AAD binding", async () => {
    const { encryptSecret, decryptSecret } = await import("@/lib/crypto/secret-box");
    const ct = encryptSecret("refresh-token-value", "connection-id-1");
    expect(ct.startsWith("v")).toBe(true);
    expect(decryptSecret(ct, "connection-id-1")).toBe("refresh-token-value");
    expect(decryptSecret(ct, "other-connection")).toBeNull();
  });

  it("throws when encryption key is missing", async () => {
    delete process.env.STORAGE_ENCRYPTION_KEY;
    delete process.env.STORAGE_ENCRYPTION_KEY_V1;
    delete process.env.STORAGE_ENCRYPTION_KEY_V2;
    const { encryptSecret } = await import("@/lib/crypto/secret-box");
    expect(() => encryptSecret("x", "aad")).toThrow(/STORAGE_ENCRYPTION_KEY/);
  });
});
