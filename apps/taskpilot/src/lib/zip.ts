/**
 * A ZIP archive from files held in memory: deflated with Node's zlib, names in
 * UTF-8, readable by Windows Explorer, macOS and every unzip tool. Server only.
 *
 * Small on purpose: no streaming and no ZIP64, so it suits exports of up to a
 * few hundred megabytes and 65,535 files.
 */

import { deflateRawSync } from "node:zlib";

export interface ZipEntry {
  /** The path inside the archive, with "/" between folders: "Bills/INV-0001.pdf". */
  name: string;
  data: Uint8Array | string;
  /** When the file was made; now by default. */
  date?: Date;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Date and time as ZIP keeps them: local time, two-second steps, from 1980. */
function dosDateTime(d: Date) {
  const year = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** A name that unzips where it should: no leading slash, no "..", no backslashes. */
function safeName(name: string): string {
  const parts = name
    .replace(/\\/g, "/")
    .split("/")
    .filter((p) => p && p !== "." && p !== "..");
  if (parts.length === 0) throw new Error("A file in the archive needs a name.");
  return parts.join("/");
}

export function createZip(entries: ZipEntry[]): Uint8Array {
  if (entries.length > 0xffff) throw new Error("Too many files for one archive.");
  const encoder = new TextEncoder();
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  const used = new Set<string>();

  for (const entry of entries) {
    let name = safeName(entry.name);
    // Two files of the same name would overwrite each other when unzipped.
    for (let i = 2; used.has(name.toLowerCase()); i++) {
      name = safeName(entry.name).replace(/(\.[^./]*)?$/, (ext) => ` (${i})${ext}`);
    }
    used.add(name.toLowerCase());

    const raw = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    const deflated = deflateRawSync(raw, { level: 6 });
    // Already-compressed files (PDF streams, xlsx) can come out bigger: store those as they are.
    const stored = deflated.length >= raw.length;
    const body = stored ? Buffer.from(raw) : deflated;
    const method = stored ? 0 : 8;
    const crc = crc32(raw);
    const nameBytes = Buffer.from(encoder.encode(name));
    const { time, date } = dosDateTime(entry.date ?? new Date());
    if (offset + body.length > 0xffffffff) throw new Error("The archive is too large.");

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // names are UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBytes, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);

    offset += local.length + nameBytes.length + body.length;
  }

  const centralSize = centrals.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...locals, ...centrals, end]));
}
