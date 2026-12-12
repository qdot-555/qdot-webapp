import { describe, expect, it } from "vitest";
import {
  readBoundedBytes,
  readBoundedFormData,
  readBoundedJson,
  InvalidRequestBodyError,
  RequestBodyTooLargeError,
} from "@/lib/http/bounded-body";

describe("bounded request bodies", () => {
  it("parses bounded JSON", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      body: JSON.stringify({ ok: true }),
    });

    await expect(readBoundedJson(request, 32)).resolves.toEqual({ ok: true });
  });

  it("rejects a declared body size above the limit before reading", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      headers: { "content-length": "100" },
      body: "small",
    });

    await expect(readBoundedBytes(request, 10)).rejects.toBeInstanceOf(
      RequestBodyTooLargeError
    );
  });

  it("rejects streamed bytes above the limit when content-length is absent", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      body: new Blob(["0123456789"]),
    });

    await expect(readBoundedBytes(request, 5)).rejects.toBeInstanceOf(
      RequestBodyTooLargeError
    );
  });

  it("parses bounded multipart form data", async () => {
    const form = new FormData();
    form.set("kind", "avatar");
    const request = new Request("https://example.test", {
      method: "POST",
      body: form,
    });

    const parsed = await readBoundedFormData(request, 1024);
    expect(parsed.get("kind")).toBe("avatar");
  });

  it("rejects malformed multipart form data", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=broken" },
      body: "not a multipart payload",
    });

    await expect(readBoundedFormData(request, 1024)).rejects.toBeInstanceOf(
      InvalidRequestBodyError
    );
  });
});
