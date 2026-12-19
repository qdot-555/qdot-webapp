import { describe, expect, it } from "vitest";
import { createZip, crc32 } from "@/lib/zip";
import { readZip } from "./helpers/read-zip";

describe("createZip", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("round-trips text and binary files, in folders, with UTF-8 names", () => {
    const binary = new Uint8Array(5000).map((_, i) => (i * 7919) % 256);
    const zip = createZip([
      { name: "a.json", data: '{"gstin":"29AABCS1429B1ZQ"}' },
      { name: "Bills/INV-26-27-0001.pdf", data: binary },
      { name: "Credit notes/नोट ₹.txt", data: "x".repeat(10_000) },
    ]);
    const files = readZip(zip);
    expect([...files.keys()]).toEqual(["a.json", "Bills/INV-26-27-0001.pdf", "Credit notes/नोट ₹.txt"]);
    expect(files.get("a.json")!.toString()).toBe('{"gstin":"29AABCS1429B1ZQ"}');
    expect(Buffer.compare(files.get("Bills/INV-26-27-0001.pdf")!, Buffer.from(binary))).toBe(0);
    expect(files.get("Credit notes/नोट ₹.txt")!.length).toBe(10_000);
  });

  it("keeps every file inside the archive and never overwrites one", () => {
    const files = readZip(
      createZip([
        { name: "../../etc/passwd", data: "1" },
        { name: "/abs\\win.txt", data: "2" },
        { name: "Bills/A.pdf", data: "3" },
        { name: "Bills/a.pdf", data: "4" },
      ])
    );
    expect([...files.keys()]).toEqual(["etc/passwd", "abs/win.txt", "Bills/A.pdf", "Bills/a (2).pdf"]);
  });

  it("makes a valid empty archive", () => {
    expect(readZip(createZip([])).size).toBe(0);
  });
});
